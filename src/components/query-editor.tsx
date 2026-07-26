/**
 * SQL query editor: dark monospace input with a live syntax-highlight overlay.
 * The transparent TextInput sits on top of a highlighted mirror so we get
 * native text editing plus colored keywords without a webview.
 */
import { useMemo, useState } from 'react';
import { Platform, Text, TextInput, View } from 'react-native';
import { editorTokens } from '@/lib/theme';

const KEYWORDS = new Set(
  `select from where and or not in is null like between order by group having limit offset distinct as join inner left right outer on union all case when then else end exists asc desc count sum avg min max insert update delete create table values with recursive cast`.split(
    ' '
  )
);

type Token = { text: string; color: string };

function tokenize(sql: string): Token[] {
  const tokens: Token[] = [];
  const re = /('(?:[^']|'')*'?)|(--[^\n]*)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)|(\s+)|(.)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sql)) !== null) {
    const [, str, comment, num, word, ws, other] = m;
    if (str !== undefined) tokens.push({ text: str, color: editorTokens.string });
    else if (comment !== undefined) tokens.push({ text: comment, color: editorTokens.comment });
    else if (num !== undefined) tokens.push({ text: num, color: editorTokens.number });
    else if (word !== undefined)
      tokens.push({
        text: word,
        color: KEYWORDS.has(word.toLowerCase()) ? editorTokens.keyword : editorTokens.plain,
      });
    else if (ws !== undefined) tokens.push({ text: ws, color: editorTokens.plain });
    else if (other !== undefined) tokens.push({ text: other, color: editorTokens.plain });
  }
  return tokens;
}

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });
const FONT = { fontFamily: MONO, fontSize: 15, lineHeight: 22 } as const;

export function QueryEditor({
  value,
  onChange,
  editable = true,
  minHeight = 140,
}: {
  value: string;
  onChange: (sql: string) => void;
  editable?: boolean;
  minHeight?: number;
}) {
  const [focused, setFocused] = useState(false);
  const tokens = useMemo(() => tokenize(value), [value]);
  return (
    <View
      className={`overflow-hidden rounded-2xl border-2 bg-editor ${focused ? 'border-primary' : 'border-line'}`}
      style={{ minHeight }}
    >
      {/* Highlighted mirror underneath… */}
      <Text style={[FONT, { padding: 14, position: 'absolute', top: 0, left: 0, right: 0 }]}>
        {tokens.map((t, i) => (
          <Text key={i} style={[FONT, { color: t.color }]}>
            {t.text}
          </Text>
        ))}
      </Text>
      {/* …transparent editable input on top. */}
      <TextInput
        multiline
        editable={editable}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        placeholder="SELECT …"
        placeholderTextColor="#4a5a70"
        style={[
          FONT,
          {
            padding: 14,
            minHeight,
            color: 'transparent',
            textAlignVertical: 'top',
          },
        ]}
        // Keep the caret visible against the dark editor.
        cursorColor="#7cb3ff"
        selectionColor="#2a4a7f"
      />
    </View>
  );
}
