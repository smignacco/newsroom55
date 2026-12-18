export type BriefMode = "essential" | "positive";
export type BriefHours = 12 | 24;
export type BriefSource = { kind: "direct" | "article"; name: string; at: number };
export type BriefStory = {
  topic: string;
  updatedAt: number;
  priority: number;
  outcome: "improvement" | "proposal" | "neutral" | "setback";
  verified: boolean;
  title: string;
  change: string;
  context: string;
  uncertainty?: string;
  sources: readonly BriefSource[];
};

const HOUR = 3_600_000;

/** A stable topic id comes from the upstream editorial step, not headline similarity. */
export function selectBrief(stories: readonly BriefStory[], now: number, mode: BriefMode, hours: BriefHours) {
  const latest = new Map<string, BriefStory>();
  for (const story of stories) {
    if (!Number.isFinite(story.updatedAt) || story.updatedAt > now || story.updatedAt < now - hours * HOUR) continue;
    const previous = latest.get(story.topic);
    if (!previous || story.updatedAt > previous.updatedAt) latest.set(story.topic, story);
  }
  return [...latest.values()]
    .filter(story => mode !== "positive" || (
      story.outcome === "improvement" && story.verified &&
      story.sources.some(s => s.kind === "direct" && s.at <= now) &&
      story.sources.some(s => s.kind === "article" && s.at <= now)
    ))
    .sort((a, b) => b.priority - a.priority || b.updatedAt - a.updatedAt)
    .slice(0, 4);
}

export function briefSpeech(story: BriefStory) {
  return [story.title, story.change, story.context, story.uncertainty].filter(Boolean).join(" ");
}

export function demoBriefStories(now: number): BriefStory[] {
  function sources(hoursAgo: number): BriefSource[] {
    return [
      { kind: "direct", name: "Télé régionale", at: now - (hoursAgo + .25) * HOUR },
      { kind: "article", name: "Journal local", at: now - hoursAgo * HOUR },
    ];
  }
  const transit: BriefStory = {
    topic: "train", updatedAt: now - HOUR, priority: 4, outcome: "improvement", verified: true,
    title: "Le train reprend du service.",
    change: "Après plusieurs jours de travaux, la ligne de banlieue a rouvert ce matin. Les premiers départs se sont déroulés à l’heure, sans qu’il soit nécessaire de prendre la navette de remplacement.",
    context: "C’est surtout un gain pour les gens qui font le trajet à l’heure de pointe. Le retour au train supprime une correspondance et rétablit l’accès direct aux gares du centre-ville.",
    uncertainty: "Le service de fin de semaine reste réduit. Les horaires habituels devraient reprendre plus tard, mais aucune date n’a été confirmée.",
    sources: sources(1),
  };
  return [
    transit,
    { ...transit, updatedAt: now - 5 * HOUR, outcome: "proposal", verified: false, sources: sources(5) },
    {
      topic: "appointments", updatedAt: now - 4 * HOUR, priority: 3, outcome: "improvement", verified: true,
      title: "Moins d’attente pour un premier rendez-vous.",
      change: "Une clinique régionale indique que le délai médian pour un premier rendez-vous est passé de six à quatre semaines, après l’ajout de plages le soir.",
      context: "Ce n’est pas juste une annonce de nouvelles plages : les premiers patients en ont déjà bénéficié. Les rendez-vous en soirée sont particulièrement utiles aux gens qui ne peuvent pas quitter le travail en pleine journée.",
      uncertainty: "Les chiffres ne couvrent qu’une clinique et un mois. On ne sait pas encore si le gain va durer.",
      sources: sources(4),
    },
    {
      topic: "road", updatedAt: now - 2 * HOUR, priority: 5, outcome: "setback", verified: true,
      title: "Un détour de plus sur la route du retour.",
      change: "Une fermeture partielle de la route principale est entrée en vigueur ce midi pendant une inspection. La circulation locale se fait encore, mais par un détour balisé.",
      context: "Si tu rentres à l’heure de pointe, c’est le changement le plus concret de la journée. Les autobus suivent le même détour; certains arrêts sont déplacés temporairement.",
      uncertainty: "La réouverture dépend du résultat de l’inspection. L’horaire de demain n’est pas encore confirmé.",
      sources: sources(2),
    },
    {
      topic: "library", updatedAt: now - 17 * HOUR, priority: 2, outcome: "improvement", verified: true,
      title: "La bibliothèque rouvre le dimanche.",
      change: "La bibliothèque de quartier a accueilli ses premiers visiteurs du dimanche depuis la réduction des horaires. Les services de prêt et les espaces de travail sont de nouveau accessibles.",
      context: "Les familles qui ne peuvent pas passer en semaine gagnent une deuxième journée en fin de semaine. Pour l’instant, le nouvel horaire ne s’applique qu’à cette succursale.",
      uncertainty: "La Ville fera le bilan de l’achalandage avant de décider si elle étend le service ailleurs.",
      sources: sources(17),
    },
    {
      topic: "bike", updatedAt: now - 8 * HOUR, priority: 1, outcome: "proposal", verified: true,
      title: "Une nouvelle piste cyclable est à l’étude.",
      change: "La Ville consulte sur un projet de piste cyclable près des écoles, mais les travaux ne sont pas encore autorisés.",
      context: "Les résidents peuvent commenter le tracé proposé avant le prochain vote.",
      sources: sources(8),
    },
  ];
}
