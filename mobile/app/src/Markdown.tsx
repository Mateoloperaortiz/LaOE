import { type MarkedToken, marked, type Token } from "marked";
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

export function Markdown({ source, open }: { source: string; open: (path: string) => void }) {
  const c = useColors();
  const tokens = useMemo(() => marked.lexer(source, { gfm: true }), [source]);
  function inline(list: Token[]): ReactNode {
    return positions(list as MarkedToken[], (token) => token.raw).map(({ item: token, start }) => {
      switch (token.type) {
        case "strong":
          return (
            <Text key={start} style={{ fontFamily: "Jakarta600" }}>
              {inline(token.tokens)}
            </Text>
          );
        case "em":
          return (
            <Text key={start} style={{ fontStyle: "italic" }}>
              {inline(token.tokens)}
            </Text>
          );
        case "del":
          return (
            <Text key={start} style={{ textDecorationLine: "line-through" }}>
              {inline(token.tokens)}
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
              {inline(token.tokens)}
            </Text>
          );
        case "br":
          return "\n";
        case "text":
          return token.tokens ? inline(token.tokens) : token.text;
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
  function blocks(list: Token[]): ReactNode {
    return positions(list as MarkedToken[], (token) => token.raw).map(({ item: token, start }) => {
      switch (token.type) {
        case "heading":
          return (
            <Label
              key={start}
              kind={token.depth < 3 ? "section" : "card"}
              accessibilityRole="header"
            >
              {inline(token.tokens)}
            </Label>
          );
        case "paragraph":
        case "text": {
          if (
            token.tokens?.length === 1 &&
            token.tokens[0].type === "image" &&
            localRoute(token.tokens[0].href)
          )
            return (
              <PrivateImage key={start} path={token.tokens[0].href} label={token.tokens[0].text} />
            );
          return (
            <Label selectable key={start}>
              {token.tokens ? inline(token.tokens) : token.text}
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
              {blocks(token.tokens)}
            </View>
          );
        case "hr":
          return <View key={start} style={{ height: 1, backgroundColor: c.line }} />;
        case "list":
          return (
            <View key={start} style={{ gap: 6 }}>
              {positions(token.items, (item) => item.raw).map(({ item, start: rowStart }, j) => (
                <View key={rowStart} style={{ flexDirection: "row", gap: 8 }}>
                  <Label>{token.ordered ? `${String(Number(token.start) + j)}.` : "•"}</Label>
                  <View style={{ flex: 1, gap: 6 }}>{blocks(item.tokens)}</View>
                </View>
              ))}
            </View>
          );
        case "table":
          return (
            <ScrollView key={start} horizontal nestedScrollEnabled>
              <View>
                {positions([token.header, ...token.rows], (row) =>
                  row.map((cell) => cell.text).join("|"),
                ).map(({ item: cells, start: rowStart }, j) => (
                  <View
                    key={rowStart}
                    style={{ flexDirection: "row", borderBottomWidth: 1, borderColor: c.line }}
                  >
                    {positions(cells, (cell) => cell.text).map(
                      ({ item: cell, start: cellStart }) => (
                        <Label
                          key={cellStart}
                          kind={j === 0 ? "card" : "body"}
                          style={{ width: 150, padding: 8 }}
                        >
                          {inline(cell.tokens)}
                        </Label>
                      ),
                    )}
                  </View>
                ))}
              </View>
            </ScrollView>
          );
        default:
          return null;
      }
    });
  }
  return <View style={{ gap: 10 }}>{blocks(tokens)}</View>;
}
