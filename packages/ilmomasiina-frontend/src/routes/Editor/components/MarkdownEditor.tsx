import React, { createContext, ReactNode, useContext, useEffect, useMemo, useRef } from "react";

import {
  addEditorWrapper$,
  addExportVisitor$,
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  codeBlockPlugin,
  codeMirrorPlugin,
  CreateLink,
  diffSourcePlugin,
  DiffSourceToggleWrapper,
  headingsPlugin,
  imagePlugin,
  LexicalVisitor,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  ListsToggle,
  markdownShortcutPlugin,
  MDXEditor,
  MDXEditorMethods,
  quotePlugin,
  realmPlugin,
  Separator,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
  UndoRedo,
} from "@mdxeditor/editor";
import FormContext from "react-bootstrap/FormContext";
import { useTranslation } from "react-i18next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import "@mdxeditor/editor/style.css";

type PlaceholderParts = {
  /** Plain text label shown above the Markdown, e.g. "(Default language)". */
  prefix?: string;
  body: string;
};

const PlaceholderContext = createContext<PlaceholderParts | undefined>(undefined);

/** Renders the placeholder as Markdown in the same grid cell as the editor, so the editor grows to fit it. */
const PlaceholderWrapper = ({ children }: { children: ReactNode }) => {
  const placeholder = useContext(PlaceholderContext);
  return (
    <div className="markdown-editor--area">
      {children}
      {placeholder && (
        <div className="markdown-editor--placeholder">
          {placeholder.prefix && <p>{placeholder.prefix}</p>}
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{placeholder.body}</ReactMarkdown>
        </div>
      )}
    </div>
  );
};

const placeholderPlugin = realmPlugin({
  init: (realm) => realm.pub(addEditorWrapper$, PlaceholderWrapper),
});

// MDXEditor exports line breaks (Shift+Enter) as soft breaks, which render as spaces. Export them as hard breaks.
const hardLineBreakVisitor: LexicalVisitor = {
  testLexicalNode: (node): node is typeof node => node.getType() === "linebreak",
  visitLexicalNode: ({ mdastParent, actions }) => {
    actions.appendToParent(mdastParent, { type: "break" });
  },
  priority: 1,
};

const hardLineBreakPlugin = realmPlugin({
  init: (realm) => realm.pub(addExportVisitor$, hardLineBreakVisitor),
});

// Only plugins and toolbar items that produce plain (GFM-compatible) Markdown, i.e. no JSX, directives or HTML.
// Tables, images and code blocks are enabled so that existing descriptions using them can be edited.
const plugins = [
  headingsPlugin(),
  listsPlugin(),
  quotePlugin(),
  linkPlugin(),
  linkDialogPlugin(),
  thematicBreakPlugin(),
  tablePlugin(),
  // Resized images would be exported as HTML <img> tags.
  imagePlugin({ disableImageResize: true }),
  codeBlockPlugin(),
  codeMirrorPlugin(),
  markdownShortcutPlugin(),
  hardLineBreakPlugin(),
  diffSourcePlugin({ viewMode: "rich-text" }),
  // Must come after diffSourcePlugin, so that the placeholder is hidden in source mode.
  placeholderPlugin(),
  toolbarPlugin({
    toolbarContents: () => (
      <DiffSourceToggleWrapper options={["rich-text", "source"]}>
        <UndoRedo />
        <Separator />
        <BoldItalicUnderlineToggles options={["Bold", "Italic"]} />
        <Separator />
        <BlockTypeSelect />
        <ListsToggle options={["bullet", "number"]} />
        <CreateLink />
      </DiffSourceToggleWrapper>
    ),
  }),
];

// Optional to match LocalizedFieldRow's `as` typing; FieldRow always provides these.
type Props = {
  value?: string;
  onChange?: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  isInvalid?: boolean;
};

/** Markdown WYSIWYG editor, usable as `as` for `FieldRow`. */
const MarkdownEditor = ({ value = "", onChange, onBlur, placeholder, isInvalid }: Props) => {
  const { t } = useTranslation();
  const controlId = useContext(FormContext).controlId as string | undefined;
  const editorRef = useRef<MDXEditorMethods>(null);
  const lastValue = useRef(value);

  // MDXEditor only reads `markdown` on mount, so push external changes (e.g. form reinitialization) manually.
  useEffect(() => {
    if (value !== lastValue.current) {
      lastValue.current = value;
      editorRef.current?.setMarkdown(value);
    }
  }, [value]);

  // The editor isn't a labelable element, so focus it manually when the field's label is clicked.
  useEffect(() => {
    if (!controlId) return undefined;
    const label = document.querySelector(`label[for="${CSS.escape(controlId)}"]`);
    const focus = () => editorRef.current?.focus();
    label?.addEventListener("click", focus);
    return () => label?.removeEventListener("click", focus);
  }, [controlId]);

  // Show the "(Default language)" prefix as plain text, so that it doesn't break e.g. a leading Markdown heading.
  const prefix = t("editor.inheritedFromDefaultLanguage");
  const placeholderParts = useMemo(() => {
    if (value || !placeholder) return undefined;
    if (placeholder.startsWith(prefix)) return { prefix: prefix.trim(), body: placeholder.slice(prefix.length) };
    return { body: placeholder };
  }, [value, placeholder, prefix]);

  return (
    <PlaceholderContext.Provider value={placeholderParts}>
      {/* Not passed as className to MDXEditor, which would also apply it to its popup container. */}
      <div className={`markdown-editor form-control p-0 ${isInvalid ? "is-invalid" : ""}`}>
        <MDXEditor
          ref={editorRef}
          contentEditableClassName="markdown-editor--content"
          markdown={value}
          plugins={plugins}
          suppressHtmlProcessing
          onChange={(markdown, initialMarkdownNormalize) => {
            // Don't mark the form dirty just because the editor normalized the initial markdown.
            if (initialMarkdownNormalize) return;
            lastValue.current = markdown;
            onChange?.(markdown);
          }}
          onBlur={() => onBlur?.()}
        />
      </div>
    </PlaceholderContext.Provider>
  );
};

export default MarkdownEditor;
