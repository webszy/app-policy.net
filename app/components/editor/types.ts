export interface MarkdownEditorProps {
  modelValue: string
  readonly?: boolean
  placeholder?: string
}

export interface MarkdownEditorExpose {
  focus(): void
  getMarkdown(): string
  setMarkdown(markdown: string): void
}

export interface MarkdownEditorEvents {
  'update:modelValue': [markdown: string]
  ready: []
  focus: []
  blur: []
  error: [error: Error]
}
