import { type MarkedToken, marked, type Token, type Tokens } from "marked";
import { type ReactNode, useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { PrivateImage } from "./Media";
import { localRoute } from "./routes";
import { Label, useColors } from "./theme";

/** El desplazamiento en el texto identifica incluso las celdas o líneas repetidas. */
function positions<T>(items: T[], text: (item: T) => string) {
  let offset = 0;
  return items.map((item) => {
    const start = offset;
    offset += text(item).length + 1;
    return { item, start };
  });
}

type Format = { c: ReturnType<typeof useColors>; open: (path: string) => void };

const emphasis = {
  strong: { fontFamily: "Jakarta600" },
  em: { fontStyle: "italic" },
  del: { textDecorationLine: "line-through" },
} as const;

export function Markdown({ source, open }: { source: string; open: (path: string) => void }) {
  const c = useColors();
  const tokens = useMemo(() => marked.lexer(source, { gfm: true }), [source]);
  return <View style={{ gap: 10 }}>{blocks(tokens, { c, open })}</View>;
}

function inline(list: Token[], format: Format): ReactNode {
  const { c, open } = format;
  return positions(list as MarkedToken[], (token) => token.raw).map(({ item: token, start }) => {
    switch (token.type) {
      case "strong":
      case "em":
      case "del":
        return (
          <Text key={start} style={emphasis[token.type]}>
            {inline(token.tokens, format)}
          </Text>
        );
      case "codespan":
        return (
          <Text key={start} style={{ fontFamily: "monospace", backgroundColor: c.selected }}>
            {token.text}
          </Text>
        );
      case "link":
        return (
          <Text
            key={start}
            accessibilityRole="link"
            onPress={() => open(token.href)}
            style={{ color: c.action, textDecorationLine: "underline" }}
          >
            {inline(token.tokens, format)}
          </Text>
        );
      case "br":
        return "\n";
      case "text":
        return token.tokens ? inline(token.tokens, format) : token.text;
      case "escape":
      case "image":
        return token.text;
      case "checkbox":
        return token.checked ? "☑ " : "☐ ";
      default:
        return null;
    }
  });
}

function blocks(list: Token[], format: Format): ReactNode {
  const { c } = format;
  return positions(list as MarkedToken[], (token) => token.raw).map(({ item: token, start }) => {
    switch (token.type) {
      case "heading":
        return (
          <Label key={start} kind={token.depth < 3 ? "section" : "card"} accessibilityRole="header">
            {inline(token.tokens, format)}
          </Label>
        );
      case "paragraph":
      case "text": {
        const [image, ...others] = token.tokens ?? [];
        if (image?.type === "image" && !others.length && localRoute(image.href))
          return <PrivateImage key={start} path={image.href} label={image.text} />;
        return (
          <Label selectable key={start}>
            {token.tokens ? inline(token.tokens, format) : token.text}
          </Label>
        );
      }
      case "code":
        return (
          <Text
            selectable
            key={start}
            style={{
              fontFamily: "monospace",
              color: c.body,
              backgroundColor: c.selected,
              padding: 10,
            }}
          >
            {token.text}
          </Text>
        );
      case "blockquote":
        return (
          <View
            key={start}
            style={{ borderLeftColor: c.action, borderLeftWidth: 3, paddingLeft: 12, gap: 6 }}
          >
            {blocks(token.tokens, format)}
          </View>
        );
      case "hr":
        return <View key={start} style={{ height: 1, backgroundColor: c.line }} />;
      case "list":
        return <ListBlock key={start} token={token} format={format} />;
      case "table":
        return <TableBlock key={start} token={token} format={format} />;
      default:
        return null;
    }
  });
}

function ListBlock({ token, format }: { token: Tokens.List; format: Format }) {
  return (
    <View style={{ gap: 6 }}>
      {positions(token.items, (item) => item.raw).map(({ item, start: rowStart }, index) => (
        <View key={rowStart} style={{ flexDirection: "row", gap: 8 }}>
          <Label>{token.ordered ? `${Number(token.start) + index}.` : "•"}</Label>
          <View style={{ flex: 1, gap: 6 }}>{blocks(item.tokens, format)}</View>
        </View>
      ))}
    </View>
  );
}

function TableBlock({ token, format }: { token: Tokens.Table; format: Format }) {
  return (
    <ScrollView horizontal nestedScrollEnabled>
      <View>
        {positions([token.header, ...token.rows], (row) =>
          row.map((cell) => cell.text).join("|"),
        ).map(({ item: cells, start: rowStart }, index) => (
          <View
            key={rowStart}
            style={{ flexDirection: "row", borderBottomWidth: 1, borderColor: format.c.line }}
          >
            {positions(cells, (cell) => cell.text).map(({ item: cell, start: cellStart }) => (
              <Label
                key={cellStart}
                kind={index === 0 ? "card" : "body"}
                style={{ width: 150, padding: 8 }}
              >
                {inline(cell.tokens, format)}
              </Label>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
