const BASE = (import.meta.env.STRAPI_URL ?? "http://localhost:1337").replace(
  /\/$/,
  "",
);
const TOKEN = import.meta.env.STRAPI_API_TOKEN ?? "";

async function get<T>(path: string): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (TOKEN) headers["Authorization"] = `Bearer ${TOKEN}`;
  const res = await fetch(`${BASE}${path}`, { headers });
  if (!res.ok)
    throw new Error(`Strapi API error ${res.status} at ${BASE}${path}`);
  return res.json();
}

// ── Media ─────────────────────────────────────────────────────────────────────

export interface StrapiMedia {
  id: number;
  url: string;
  alternativeText: string | null;
  width: number | null;
  height: number | null;
}

/** Resolve a Strapi media URL to an absolute URL. */
export function mediaUrl(media: StrapiMedia | null | undefined): string | null {
  if (!media?.url) return null;
  if (media.url.startsWith("http://") || media.url.startsWith("https://"))
    return media.url;
  return `${BASE}${media.url}`;
}

// ── Rich text (Strapi v5 Blocks) ──────────────────────────────────────────────

export type TextNode = {
  type: "text";
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  code?: boolean;
};

export type LinkNode = {
  type: "link";
  url: string;
  children: InlineNode[];
};

export type InlineNode = TextNode | LinkNode;

export type ListItemNode = {
  type: "list-item";
  children: InlineNode[];
};

export type StrapiBlock =
  | { type: "paragraph"; children: InlineNode[] }
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; children: InlineNode[] }
  | { type: "list"; format: "ordered" | "unordered"; children: ListItemNode[] }
  | { type: "quote"; children: InlineNode[] }
  | { type: "code"; children: [{ type: "text"; text: string }] }
  | {
      type: "image";
      image: StrapiMedia;
      children: [{ type: "text"; text: "" }];
    };

// ── Content type interfaces ───────────────────────────────────────────────────

export interface GalleryItem {
  id: number;
  caption: string;
  image: StrapiMedia | null;
}

export interface Stat {
  id: number;
  number: string;
  label: string;
}

export interface Homepage {
  hero_eyebrow: string;
  hero_title: string;
  hero_body: string;
  hero_cta_primary: string;
  hero_cta_secondary: string;
  hero_image: StrapiMedia | null;
  gallery_section_title: string;
  gallery_section_subtitle: string;
  gallery_items: GalleryItem[];
  about_title: string;
  about_body: string;
  about_cta_text: string;
  about_stats: Stat[];
  join_cta_title: string;
  join_cta_body: string;
  join_cta_button: string;
}

export interface AboutPage {
  hero_title: string;
  hero_subtitle: string;
  story_title: string;
  story_paragraphs: StrapiBlock[];
  story_image: StrapiMedia | null;
  rehearsal_day_time: string;
  rehearsal_venue_name: string;
  rehearsal_address: string;
  rehearsal_map_url: string;
  director_name: string;
  director_role: string;
  director_bio: string;
  director_image: StrapiMedia | null;
}

export interface ExpectItem {
  id: number;
  text: string;
}

export interface JoinPage {
  hero_eyebrow: string;
  hero_title: string;
  hero_subtitle: string;
  expect_items: ExpectItem[];
  rehearsal_when: string;
  rehearsal_where: string;
  contact_email: string;
}

export interface Global {
  site_name: string;
  contact_email: string;
  instagram_url: string;
  facebook_url: string;
  youtube_url: string;
}

export interface NewsPost {
  id: number;
  documentId: string;
  title: string;
  slug: string;
  date: string;
  summary: string;
  content: StrapiBlock[];
  image: StrapiMedia | null;
}

// ── API functions ─────────────────────────────────────────────────────────────

export async function getHomepage(draft = false): Promise<Homepage> {
  const status = draft ? "&status=draft" : "";
  const { data } = await get<{ data: Homepage }>(
    "/api/homepage" +
      "?populate[hero_image]=true" +
      "&populate[about_stats]=true" +
      "&populate[gallery_items][populate][image]=true" +
      status,
  );
  return data;
}

export async function getAboutPage(draft = false): Promise<AboutPage> {
  const status = draft ? "&status=draft" : "";
  const { data } = await get<{ data: AboutPage }>(
    `/api/about-page?populate[0]=story_image&populate[1]=director_image${status}`,
  );
  return data;
}

export async function getJoinPage(draft = false): Promise<JoinPage> {
  const status = draft ? "&status=draft" : "";
  const { data } = await get<{ data: JoinPage }>(
    "/api/join-page?populate[0]=expect_items" + status,
  );
  return data;
}

export async function getGlobal(draft = false): Promise<Global> {
  const status = draft ? "&status=draft" : "";
  const { data } = await get<{ data: Global }>("/api/global" + status);
  return data;
}

export async function getNewsPosts(draft = false): Promise<NewsPost[]> {
  const status = draft ? "&status=draft" : "";
  const { data } = await get<{ data: NewsPost[] }>(
    "/api/news-posts?populate[0]=image&sort=date:desc&pagination[pageSize]=100" +
      status,
  );
  return data;
}

export async function getNewsPost(
  slug: string,
  draft = false,
): Promise<NewsPost | null> {
  const status = draft ? "&status=draft" : "";
  const { data } = await get<{ data: NewsPost[] }>(
    `/api/news-posts?filters[slug][$eq]=${encodeURIComponent(slug)}&populate[0]=image${status}`,
  );
  return data[0] ?? null;
}
