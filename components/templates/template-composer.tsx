"use client";

import { useEffect, useId, useRef, useState } from "react";
import { EditorContent, mergeAttributes, Node, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import {
  BoldIcon,
  ChevronDownIcon,
  ImageIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  Loader2Icon,
  PlusIcon,
  Redo2Icon,
  UnderlineIcon,
  Undo2Icon,
  UploadIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { fromEditorHtml, toEditorHtml } from "@/lib/email/gmail";
import { TEMPLATE_ATTRIBUTES } from "@/lib/templates/render";
import type { TemplateAttribute } from "@/lib/templates/types";
import {
  UploadError,
  uploadAttachment,
  validateUploadFile,
} from "@/lib/uploads/client";
import { IMAGE_ACCEPT, UPLOAD_ACCEPT } from "@/lib/uploads/schema";
import { normalizeOptionalHttpUrl } from "@/lib/validation/url";
import { cn } from "@/lib/utils";

interface TemplateComposerProps {
  body: string;
  onBodyChange: (value: string) => void;
  subject?: string;
  onSubjectChange?: (value: string) => void;
  /** A template/sequence step shows a subject; a reply keeps its own. */
  showSubject?: boolean;
  /** Attribute tokens only make sense in a template, not a manual reply. */
  showAttributes?: boolean;
  subjectPlaceholder?: string;
  subjectError?: string;
  bodyError?: string;
  /** Typing cap; per-recipient overrides allow a longer rendered subject. */
  subjectMaxLength?: number;
  /** Locks the composer (subject, toolbar, and body) while a save is in flight. */
  disabled?: boolean;
  /** Editor min-height utility, for example `min-h-[160px]` for an Inbox reply. */
  editorMinHeightClass?: string;
  /**
   * `minimal` keeps bold, italic, link, and image only (the mailbox signature
   * dialog); `full` is the template and sequence editor.
   */
  toolbar?: "full" | "minimal";
  /** Accessible name for the editor; defaults to "Email body". */
  bodyLabel?: string;
}

/**
 * A line is a `<div>`, as in Gmail: Enter starts the next line and a blank line
 * is typed, so the editor shows the spacing that is sent.
 */
const Line = Node.create({
  name: "paragraph",
  priority: 1000,
  group: "block",
  content: "inline*",
  parseHTML() {
    return [{ tag: "div" }, { tag: "p" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes), 0];
  },
});

// Gmail's compose face as Ben sees it: 14px Arial, no space between lines. The weights are
// spelled out because the app's body weight (300) makes `bolder` resolve to
// Arial's regular face.
const EDITOR_CONTENT_CLASS = [
  "px-4 py-3 font-[Arial,Helvetica,sans-serif] font-[400] text-[14px] leading-normal text-foreground outline-none",
  "[&_b]:font-[700] [&_strong]:font-[700]",
  "[&_h1]:text-[32px] [&_h1]:font-[700]",
  "[&_h2]:text-[18px] [&_h2]:font-[700]",
  "[&_h3]:font-[700]",
  // Lists and quotes as Gmail lays them out.
  "[&_ul]:my-[1em] [&_ul]:list-disc [&_ul]:pl-10 [&_ol]:my-[1em] [&_ol]:list-decimal [&_ol]:pl-10 [&_li]:ml-[15px]",
  "[&_blockquote]:ml-[0.8ex] [&_blockquote]:border-l [&_blockquote]:border-[rgb(204,204,204)] [&_blockquote]:pl-[1ex]",
  "[&_a]:text-brand [&_a]:underline",
  "[&_img]:my-2 [&_img]:max-w-full [&_img]:rounded",
  "[&_hr]:my-4 [&_hr]:border-border",
  "[&_code]:rounded [&_code]:bg-secondary [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs",
].join(" ");

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface ToolbarButtonProps {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function ToolbarButton({
  label,
  active = false,
  disabled = false,
  onClick,
  children,
}: ToolbarButtonProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // Keep the editor selection while pressing a toolbar control.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "text-muted-foreground hover:text-foreground",
        active && "text-foreground",
      )}
    >
      {children}
    </Button>
  );
}

/**
 * The email composer: name-free, it only holds the subject row, the formatting
 * toolbar, the rich body, and the attribute inserter.
 */
export function TemplateComposer({
  body,
  onBodyChange,
  subject = "",
  onSubjectChange = () => {},
  showSubject = true,
  showAttributes = true,
  subjectPlaceholder = "Subject",
  subjectError,
  subjectMaxLength = 200,
  bodyError,
  disabled = false,
  editorMinHeightClass = "min-h-[320px]",
  toolbar = "full",
  bodyLabel = "Email body",
}: TemplateComposerProps) {
  const minimalToolbar = toolbar === "minimal";
  // The minimal toolbar is the signature editor.
  const mode = minimalToolbar ? "signature" : "body";
  const subjectId = useId();
  const subjectErrorId = useId();
  const bodyErrorId = useId();

  const [urlKind, setUrlKind] = useState<"link" | "image">("link");
  const [urlOpen, setUrlOpen] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadFileName, setUploadFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attributeOpen, setAttributeOpen] = useState(false);
  const [fallbacks, setFallbacks] = useState<Record<TemplateAttribute, string>>(
    {
      first_name: "",
      last_name: "",
      full_name: "",
      company: "",
      job_title: "",
      website: "",
    },
  );

  const editor = useEditor({
    extensions: [
      Line,
      StarterKit.configure({
        paragraph: false,
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: {
            rel: "noopener noreferrer nofollow",
            target: "_blank",
          },
        },
      }),
      Image.configure({ allowBase64: false }),
    ],
    content: toEditorHtml(body, mode),
    editable: !disabled,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: `${editorMinHeightClass} ${EDITOR_CONTENT_CLASS}`,
        "aria-label": bodyLabel,
        role: "textbox",
        "aria-multiline": "true",
      },
    },
    onUpdate: ({ editor: instance }) => {
      onBodyChange(fromEditorHtml(instance.getHTML()));
    },
  });

  // Keep the composer in sync when the parent swaps templates (create/edit).
  useEffect(() => {
    if (editor === null) return;
    if (fromEditorHtml(editor.getHTML()) === body) return;
    // Older `<p>` markup is shown as the lines it will be sent as.
    editor.commands.setContent(toEditorHtml(body, mode), { emitUpdate: false });
  }, [editor, body, mode]);

  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [editor, disabled]);

  function openUrlDialog(kind: "link" | "image") {
    setUrlKind(kind);
    setUrlInput("");
    setUrlError(null);
    setUploadError(null);
    setUploadFileName(null);
    setUrlOpen(true);
  }

  function closeUrlDialog() {
    setUrlOpen(false);
    setUrlError(null);
    setUploadError(null);
    setUploadFileName(null);
  }

  function applyUrl() {
    if (editor === null || !urlOpen) return;

    const normalized = normalizeOptionalHttpUrl(urlInput);
    if (normalized === null) {
      setUrlError("Enter a valid http(s) URL.");
      return;
    }

    if (urlKind === "link") {
      if (editor.state.selection.empty) {
        const label = urlInput.trim() === "" ? normalized : urlInput.trim();
        editor
          .chain()
          .focus()
          .insertContent(
            `<a href="${escapeHtml(normalized)}">${escapeHtml(label)}</a>`,
          )
          .run();
      } else {
        editor
          .chain()
          .focus()
          .extendMarkRange("link")
          .setLink({ href: normalized })
          .run();
      }
    } else {
      editor.chain().focus().setImage({ src: normalized }).run();
    }

    closeUrlDialog();
  }

  async function handleFileChange(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0] ?? null;
    // Allow picking the same file again after a failure.
    event.target.value = "";
    if (file === null || editor === null) return;

    if (minimalToolbar && !file.type.startsWith("image/")) {
      setUploadError("Choose an image file.");
      return;
    }

    const validationError = validateUploadFile(file);
    if (validationError !== null) {
      setUploadError(validationError);
      return;
    }

    setUploadError(null);
    setUploadFileName(file.name);
    setUploading(true);

    try {
      const uploaded = await uploadAttachment(file);

      if (uploaded.isImage) {
        editor.chain().focus().setImage({ src: uploaded.url }).run();
      } else {
        editor
          .chain()
          .focus()
          .insertContent(
            `<a href="${escapeHtml(uploaded.url)}">${escapeHtml(uploaded.fileName)}</a>`,
          )
          .run();
      }

      closeUrlDialog();
    } catch (error) {
      setUploadError(
        error instanceof UploadError
          ? error.message
          : "Upload failed. Try again.",
      );
    } finally {
      setUploading(false);
    }
  }

  function insertAttribute(attribute: TemplateAttribute) {
    if (editor === null) return;

    // Braces would terminate the token early, so keep the fallback plain text.
    const fallback = fallbacks[attribute].trim().replace(/[{}]/g, "");
    const token =
      fallback === ""
        ? `{{${attribute}}}`
        : `{{${attribute}|${fallback}}}`;

    // Insert at the editor's retained selection, then hand focus back.
    editor.chain().focus().insertContent(token).run();
    setFallbacks((current) => ({ ...current, [attribute]: "" }));
    setAttributeOpen(false);
  }

  const inactive = editor === null || disabled;

  return (
    <div className="rounded-lg border border-border">
      {showSubject ? (
        <div className="border-b border-border px-4 py-2.5">
          <Label htmlFor={subjectId} className="sr-only">
            Subject
          </Label>
          <Input
            id={subjectId}
            value={subject}
            onChange={(event) => onSubjectChange(event.target.value)}
            placeholder={subjectPlaceholder}
            maxLength={subjectMaxLength}
            autoComplete="off"
            disabled={disabled}
            aria-invalid={subjectError !== undefined}
            aria-describedby={
              subjectError !== undefined ? subjectErrorId : undefined
            }
            className="h-8 border-0 px-0 text-sm font-medium shadow-none focus-visible:ring-0"
          />
          {subjectError !== undefined ? (
            <p id={subjectErrorId} className="pt-1 text-xs text-destructive">
              {subjectError}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/60 px-2 py-1">
        <ToolbarButton
          label="Bold"
          active={editor?.isActive("bold") ?? false}
          disabled={inactive}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <BoldIcon aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label="Italic"
          active={editor?.isActive("italic") ?? false}
          disabled={inactive}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <ItalicIcon aria-hidden="true" />
        </ToolbarButton>
        {minimalToolbar ? null : (
          <>
            <ToolbarButton
              label="Underline"
              active={editor?.isActive("underline") ?? false}
              disabled={inactive}
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
            >
              <UnderlineIcon aria-hidden="true" />
            </ToolbarButton>
            <span className="mx-1 h-4 w-px bg-muted" aria-hidden="true" />
            <ToolbarButton
              label="Bulleted list"
              active={editor?.isActive("bulletList") ?? false}
              disabled={inactive}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
            >
              <ListIcon aria-hidden="true" />
            </ToolbarButton>
            <ToolbarButton
              label="Numbered list"
              active={editor?.isActive("orderedList") ?? false}
              disabled={inactive}
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            >
              <ListOrderedIcon aria-hidden="true" />
            </ToolbarButton>
          </>
        )}
        <span className="mx-1 h-4 w-px bg-muted" aria-hidden="true" />
        <ToolbarButton
          label="Insert link"
          disabled={inactive}
          onClick={() => openUrlDialog("link")}
        >
          <LinkIcon aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          label={minimalToolbar ? "Insert image" : "Insert image or file"}
          disabled={inactive}
          onClick={() => openUrlDialog("image")}
        >
          <ImageIcon aria-hidden="true" />
        </ToolbarButton>
        {minimalToolbar ? null : (
          <>
            <span className="mx-1 h-4 w-px bg-muted" aria-hidden="true" />
            <ToolbarButton
              label="Undo"
              disabled={inactive || !(editor?.can().undo() ?? false)}
              onClick={() => editor?.chain().focus().undo().run()}
            >
              <Undo2Icon aria-hidden="true" />
            </ToolbarButton>
            <ToolbarButton
              label="Redo"
              disabled={inactive || !(editor?.can().redo() ?? false)}
              onClick={() => editor?.chain().focus().redo().run()}
            >
              <Redo2Icon aria-hidden="true" />
            </ToolbarButton>
          </>
        )}
      </div>

      <EditorContent editor={editor} />
      {bodyError !== undefined ? (
        <p id={bodyErrorId} className="px-4 pb-2 text-xs text-destructive">
          {bodyError}
        </p>
      ) : null}

      {showAttributes ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2">
          <Popover
            open={disabled ? false : attributeOpen}
            onOpenChange={setAttributeOpen}
          >
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" size="sm" disabled={disabled}>
              <PlusIcon aria-hidden="true" />
              Insert attribute
              <ChevronDownIcon aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            sideOffset={6}
            className="w-96 max-w-[calc(100vw-2rem)] p-3"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              editor?.commands.focus();
            }}
          >
            <div className="mb-2 flex items-center gap-2 px-2 text-xs text-muted-foreground">
              <span className="w-28 shrink-0 font-medium tracking-wide uppercase">
                Attribute
              </span>
              <span className="flex-1">Fallback (optional)</span>
            </div>
            <div className="space-y-1.5">
              {TEMPLATE_ATTRIBUTES.map((attribute) => (
                <div key={attribute.key} className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 w-28 shrink-0 justify-start px-2 text-sm font-normal"
                    // Keep the editor selection while picking the attribute.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => insertAttribute(attribute.key)}
                  >
                    <PlusIcon
                      aria-hidden="true"
                      className="size-3.5 text-muted-foreground/80"
                    />
                    {attribute.label}
                  </Button>
                  <Input
                    value={fallbacks[attribute.key]}
                    onChange={(event) =>
                      setFallbacks((current) => ({
                        ...current,
                        [attribute.key]: event.target.value,
                      }))
                    }
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        insertAttribute(attribute.key);
                      }
                    }}
                    placeholder="Fallback"
                    maxLength={200}
                    autoComplete="off"
                    spellCheck={false}
                    aria-label={`Fallback for ${attribute.label}`}
                    className="h-8"
                  />
                </div>
              ))}
            </div>
          </PopoverContent>
          </Popover>
        </div>
      ) : null}

      <Dialog
        open={disabled ? false : urlOpen}
        onOpenChange={(open) => {
          if (!open && !uploading) closeUrlDialog();
        }}
      >
        <DialogContent
          className="sm:max-w-md"
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editor?.commands.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {urlKind === "image"
                ? minimalToolbar
                  ? "Insert image"
                  : "Insert image or file"
                : "Insert link"}
            </DialogTitle>
          </DialogHeader>
          {urlKind === "image" ? (
            <>
              <div className="space-y-1.5">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-start"
                  disabled={uploading}
                  aria-busy={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploading ? (
                    <Loader2Icon
                      aria-hidden="true"
                      className="animate-spin"
                    />
                  ) : (
                    <UploadIcon aria-hidden="true" />
                  )}
                  {uploading ? "Uploading…" : "Upload from computer"}
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={minimalToolbar ? IMAGE_ACCEPT : UPLOAD_ACCEPT}
                  className="hidden"
                  disabled={uploading}
                  aria-label="Upload a file"
                  onChange={handleFileChange}
                />
                {uploading && uploadFileName !== null ? (
                  <p className="truncate text-xs text-muted-foreground">
                    {uploadFileName}
                  </p>
                ) : null}
                {uploadError !== null ? (
                  <p role="alert" className="text-xs text-destructive">
                    {uploadError}
                  </p>
                ) : null}
              </div>
              <div
                className="flex items-center gap-3 text-xs text-muted-foreground/80"
                aria-hidden="true"
              >
                <span className="h-px flex-1 bg-muted" />
                or
                <span className="h-px flex-1 bg-muted" />
              </div>
            </>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="composer-url">URL</Label>
            <Input
              id="composer-url"
              value={urlInput}
              onChange={(event) => {
                setUrlInput(event.target.value);
                setUrlError(null);
              }}
              placeholder="https://example.com"
              autoComplete="off"
              disabled={uploading}
              aria-invalid={urlError !== null}
              aria-describedby={urlError !== null ? "composer-url-error" : undefined}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  applyUrl();
                }
              }}
            />
            {urlError !== null ? (
              <p id="composer-url-error" className="text-xs text-destructive">
                {urlError}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={uploading}
              onClick={closeUrlDialog}
            >
              Cancel
            </Button>
            <Button type="button" disabled={uploading} onClick={applyUrl}>
              {urlKind === "image" ? "Insert" : "Insert link"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
