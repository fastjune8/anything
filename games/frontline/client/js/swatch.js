// 스킨의 네모 견본 (상점 카드 · 배틀패스 칸). 무늬가 있으면 css/shop.css 의 .swatch.pat-종류 가 --c(몸) --c2 --a --b(무늬 색) 로 그린다
export function swatchOf(skin) {
  const c = skin.colors, p = skin.pattern;
  const vars = `--c:${c.body};--c2:${c.body2};--a:${p?.color || c.accent};--b:${p?.color2 || c.core}`;
  return {
    cls: `swatch${p ? ` pat-${p.type}` : ''}`,
    style: p ? vars : `${vars};background:linear-gradient(135deg, ${c.body} 0 45%, ${c.accent} 45% 62%, ${c.dark} 62% 100%)`,
  };
}
