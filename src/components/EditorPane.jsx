import CodeMirror from "@uiw/react-codemirror";
import { cpp } from "@codemirror/lang-cpp";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView } from "@codemirror/view";
import { useStore } from "../state/store.js";

export default function EditorPane() {
  const sketchCode = useStore((s) => s.sketchCode);
  const setSketch = useStore((s) => s.setSketch);

  return (
    <div className="h-full min-w-0 flex-1 overflow-hidden bg-ink-950">
      <CodeMirror
        value={sketchCode}
        onChange={(v) => setSketch(v)}
        height="100%"
        style={{ height: "100%" }}
        extensions={[cpp(), EditorView.lineWrapping]}
        theme={oneDark}
        basicSetup={{
          foldGutter: true,
          autocompletion: true,
          highlightActiveLine: true,
          highlightSelectionMatches: true,
        }}
        placeholder="// your ESP32 sketch"
      />
    </div>
  );
}