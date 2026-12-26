type Color = number[];

const hexadecimal = (channel: number) =>
  Math.round(channel * 255)
    .toString(16)
    .padStart(2, "0");

export function colorStyle(property: "color" | "background", [red, green, blue, alpha]: Color): string {
  const channels = alpha < 1 ? [red, green, blue, alpha] : [red, green, blue];
  return `${property}: #${channels.map(hexadecimal).join("")};`;
}

export function textStyle(color: Color, fontSize: number): string {
  return `${colorStyle("color", color)} font-size: ${fontSize}px;`;
}
