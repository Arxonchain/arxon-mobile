import type { CSSProperties } from "react";
/** Figma assets. Width and height match each SVG root. Do not stretch them. */
export function FigmaImg({
  src,
  style,
  width,
  height,
  alt = '',
}: {
  src: string;
  width: number;
  height: number;
  alt?: string;
  style?: CSSProperties;
}) {
  return <img style={style} src={src} alt={alt} width={width} height={height} />;
}
