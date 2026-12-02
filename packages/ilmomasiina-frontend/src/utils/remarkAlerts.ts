import type { Blockquote, Root } from "mdast";

export const ALERT_TYPES = ["note", "tip", "important", "warning", "caution"] as const;

export type AlertType = (typeof ALERT_TYPES)[number];

export type RemarkAlertsOptions = {
  /** Localized titles shown at the top of each alert. */
  titles: Record<AlertType, string>;
};

const MARKER = /^\[!(note|tip|important|warning|caution)\][ \t]*(\r\n|\r|\n|$)/i;

/** Converts a blockquote to an alert if it starts with an alert marker, otherwise returns it as is. */
function convertAlert(node: Blockquote, { titles }: RemarkAlertsOptions): Blockquote {
  if (node.children.length === 0) return node;
  const [paragraph, ...rest] = node.children;
  if (paragraph.type !== "paragraph" || paragraph.children.length === 0) return node;
  const [text, ...phrasing] = paragraph.children;
  if (text.type !== "text") return node;

  const match = MARKER.exec(text.value);
  if (!match) return node;
  const type = match[1].toLowerCase() as AlertType;
  const afterMarker = text.value.slice(match[0].length);

  // The marker line must end inside this text node, or right after it with a
  // hard break or the end of the paragraph. Otherwise, e.g. `[!NOTE] **text**`,
  // there is other content on the marker line and this is a plain quote.
  if (match[2] === "" && phrasing.length > 0) {
    if (phrasing[0].type !== "break") return node;
    phrasing.shift();
  }

  // Remove the marker from the first paragraph, and drop the paragraph if nothing remains.
  if (afterMarker !== "") phrasing.unshift({ ...text, value: afterMarker });
  const body = phrasing.length > 0 ? [{ ...paragraph, children: phrasing }, ...rest] : rest;

  // Like GitHub, require some actual content after the marker.
  const hasContent = body.some(
    (child) => child.type !== "definition" && !(child.type === "html" && /^\s*<!--[\s\S]*-->\s*$/.test(child.value)),
  );
  if (!hasContent) return node;

  return {
    ...node,
    children: [
      {
        type: "paragraph",
        children: [{ type: "text", value: titles[type] }],
        data: { hProperties: { className: ["ilmo--alert-title"] } },
      },
      ...body,
    ],
    data: {
      ...node.data,
      hName: "div",
      hProperties: {
        ...node.data?.hProperties,
        className: ["ilmo--alert", `ilmo--alert-${type}`],
        role: "note",
      },
    },
  };
}

/**
 * Converts GitHub-style alert blockquotes into callout boxes.
 *
 * ```markdown
 * > [!WARNING]
 * > Signup is binding.
 * ```
 *
 * Like GitHub, only top-level blockquotes whose first line is just the marker
 * and that have content after it count. The marker is replaced with a title
 * paragraph, and the blockquote becomes a `div.ilmo--alert.ilmo--alert-<type>`.
 * Other blockquotes are left untouched.
 *
 * Syntax: https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax#alerts
 */
export default function remarkAlerts(options: RemarkAlertsOptions) {
  return (tree: Root): Root => ({
    ...tree,
    children: tree.children.map((node) => (node.type === "blockquote" ? convertAlert(node, options) : node)),
  });
}
