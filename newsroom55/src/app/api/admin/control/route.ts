import { getDisplayView, setDisplayView } from "@/lib/control/display-view";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { boot } from "@/lib/boot";
import { getDb, setSetting } from "@/lib/database";
import {
  getBoardControlState,
  issueBoardDisplayCommand,
  updateBoardControlState,
} from "@/lib/control/state";
import {
  getRoomOsPowerState,
  sendRoomOsCommand,
  type RoomOsAction,
} from "@/lib/roomos/client";
import { CHALET_VOLUME, getChaletVolume } from "@/lib/control/chalet";
import { prepareCatalogChannel, readyCatalogChannel } from "@/lib/video/remote-catalog.mjs";
import { requireAdmin } from "@/lib/security/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z
  .object({
    channelId: z.number().int().positive().optional(),
    channelIds: z
      .array(z.number().int().positive())
      .min(1)
      .max(4)
      .refine((ids) => new Set(ids).size === ids.length)
      .optional(),
    catalogChannelId: z.number().int().positive().optional(),
    audioChannelId: z.number().int().positive().optional(),
    layoutMode: z.enum(["grid", "focus"]).optional(),
    focusChannelId: z.number().int().positive().optional(),
    muted: z.boolean().optional(),
    power: z.enum(["standby", "signage", "wake"]).optional(),
    volume: z.enum(["up", "down"]).optional(),
    displayView: z.enum(["newsroom", "ski-garceau"]).optional(),
    tvVolume: z.number().int().min(0).max(100).optional(),
    displayCommand: z.enum(["reload", "open-story", "close-story"]).optional(),
    storyId: z.number().int().positive().optional(),
  })
  .refine((value) => Object.keys(value).length > 0)
  .superRefine((value, context) => {
    if (value.displayCommand === "open-story" && value.storyId === undefined) {
      context.addIssue({
        code: "custom",
        message: "storyId is required to open a story",
        path: ["storyId"],
      });
    }
    if (value.storyId !== undefined && value.displayCommand !== "open-story") {
      context.addIssue({
        code: "custom",
        message: "storyId is only valid with open-story",
        path: ["storyId"],
      });
    }
  });

export async function GET(req: NextRequest) {
  await boot();
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;
  const state = getBoardControlState();
  try {
    const powerState = await getRoomOsPowerState();
    return NextResponse.json({
      ...state,
      tvVolume: getChaletVolume(),
      displayView: getDisplayView(),
      powerState,
      roomOsSynchronized: true,
    });
  } catch {
    return NextResponse.json({
      ...state,
      tvVolume: getChaletVolume(),
      displayView: getDisplayView(),
      roomOsSynchronized: false,
    });
  }
}

export async function PATCH(req: NextRequest) {
  await boot();
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  if (parsed.data.displayView !== undefined) {
    if (Object.keys(parsed.data).length !== 1) return NextResponse.json({ error: "Envoyez le changement de vue séparément." }, { status: 400 });
    return NextResponse.json({ displayView: setDisplayView(parsed.data.displayView) });
  }

  if (parsed.data.tvVolume !== undefined) {
    if (Object.keys(parsed.data).length !== 1) return NextResponse.json({ error: "Send TV volume separately" }, { status: 400 });
    setSetting(CHALET_VOLUME, String(parsed.data.tvVolume));
    return NextResponse.json({ ...getBoardControlState(), tvVolume: getChaletVolume() });
  }

  if (parsed.data.displayCommand === "open-story") {
    const story = getDb()
      .prepare("SELECT id FROM news_items WHERE id = ?")
      .get(parsed.data.storyId) as { id: number } | undefined;
    if (!story) {
      return NextResponse.json({ error: "Story not found" }, { status: 404 });
    }
  }

  if (parsed.data.displayCommand) {
    return NextResponse.json(
      issueBoardDisplayCommand(
        parsed.data.displayCommand,
        parsed.data.displayCommand === "open-story" ? parsed.data.storyId : null,
      ),
    );
  }

  const current = getBoardControlState();
  const requestedIds =
    parsed.data.channelIds ??
    (parsed.data.channelId !== undefined ? [parsed.data.channelId] : current.channelIds);
  const catalogId = parsed.data.catalogChannelId;
  if (catalogId !== undefined) {
    if (!parsed.data.channelIds?.includes(catalogId) || parsed.data.power || parsed.data.volume) {
      return NextResponse.json({ error: "Sélection de chaîne invalide." }, { status: 400 });
    }
    const result = await prepareCatalogChannel(getDb(), catalogId);
    if (result !== "ready") {
      const messages = {
        missing: "Cette chaîne n’est plus dans le catalogue.",
        unsupported: "Cette adresse ne permet pas la lecture directe. Essaie une autre version de la chaîne.",
        busy: "Deux directs sont déjà en cours de vérification. Réessaie dans quelques secondes.",
        unreachable: "Impossible de lire ce flux directement pour l’instant. Essaie une autre version de la chaîne ou réessaie dans une minute.",
        changed: "Le lien de cette chaîne a changé. Réessaie.",
      };
      return NextResponse.json({ error: messages[result] }, { status: result === "busy" ? 503 : 409 });
    }
  }
  if (parsed.data.channelIds || parsed.data.channelId !== undefined) {
    const placeholders = requestedIds.map(() => "?").join(",");
    const rows = getDb()
      .prepare(
        `SELECT id FROM tv_channels
         WHERE id IN (${placeholders}) AND (enabled = 1 OR id = ?)
           AND adapter = 'hls' AND stream_ref IS NOT NULL`,
      )
      .all(...requestedIds, catalogId ?? null) as { id: number }[];
    if (rows.length !== requestedIds.length) {
      return NextResponse.json(
        { error: "Every source must be an enabled and configured HLS channel" },
        { status: 400 },
      );
    }
  }
  if (
    parsed.data.audioChannelId !== undefined &&
    !requestedIds.includes(parsed.data.audioChannelId)
  ) {
    return NextResponse.json(
      { error: "The audio source must be one of the displayed channels" },
      { status: 400 },
    );
  }
  if (
    parsed.data.focusChannelId !== undefined &&
    !requestedIds.includes(parsed.data.focusChannelId)
  ) {
    return NextResponse.json(
      { error: "The focused source must be one of the displayed channels" },
      { status: 400 },
    );
  }

  if (parsed.data.power || parsed.data.volume) {
    try {
      if (parsed.data.power) {
        const action: RoomOsAction =
          parsed.data.power === "standby"
            ? "standby"
            : parsed.data.power === "signage"
              ? "halfwake"
              : "wake";
        await sendRoomOsCommand(action);
      }
      if (parsed.data.volume) {
        await sendRoomOsCommand(
          parsed.data.volume === "up" ? "volume-up" : "volume-down",
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "RoomOS command failed";
      return NextResponse.json({ error: message }, { status: 502 });
    }
  }

  const db = getDb();
  if (catalogId !== undefined && !readyCatalogChannel(db, catalogId)) {
    return NextResponse.json({ error: "Le lien de cette chaîne a changé. Réessayez." }, { status: 409 });
  }
  const state = db.transaction(() => {
    if (catalogId !== undefined) db.prepare("UPDATE tv_channels SET enabled = 1 WHERE id = ?").run(catalogId);
    return updateBoardControlState({
      channelId: parsed.data.channelId,
      channelIds: parsed.data.channelIds,
      audioChannelId: parsed.data.audioChannelId,
      layoutMode: parsed.data.layoutMode,
      focusChannelId: parsed.data.focusChannelId,
      muted: parsed.data.muted,
      powerState: parsed.data.power
        ? parsed.data.power === "standby"
          ? "standby"
          : parsed.data.power === "signage"
            ? "halfwake"
            : "active"
        : undefined,
    });
  })();
  return NextResponse.json({ ...state, tvVolume: getChaletVolume() });
}
