/* Procedural refraction filter for the liquid-glass nav. Referenced by the CSS
   `backdrop-filter: ... url('#lpLiquidGlass')`. Renders nothing (0×0).
   Chromium-only — Safari/Firefox ignore url() in backdrop-filter and fall back
   to blur+saturate (handled in globals.css). Over the smooth hero gradient
   there's little to bend, so it's near-invisible there by design; it comes
   alive once the pill floats over detailed content while scrolling. */
export function LiquidGlassFilter() {
  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      style={{ position: 'absolute', width: 0, height: 0, pointerEvents: 'none' }}
    >
      <filter
        id="lpLiquidGlass"
        x="-20%"
        y="-20%"
        width="140%"
        height="140%"
        colorInterpolationFilters="sRGB"
      >
        <feGaussianBlur in="SourceGraphic" stdDeviation="1" result="pre" />
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.008 0.012"
          numOctaves={2}
          seed={42}
          result="noise"
        />
        <feDisplacementMap
          in="pre"
          in2="noise"
          scale={36}
          xChannelSelector="R"
          yChannelSelector="G"
          result="displaced"
        />
        <feColorMatrix
          in="displaced"
          type="saturate"
          values="1.5"
          result="sat"
        />
        <feSpecularLighting
          in="noise"
          surfaceScale={3}
          specularConstant={0.9}
          specularExponent={20}
          lightingColor="#ffffff"
          result="spec"
        >
          <feDistantLight azimuth={225} elevation={55} />
        </feSpecularLighting>
        <feComposite in="spec" in2="sat" operator="in" result="specClip" />
        <feBlend in="sat" in2="specClip" mode="screen" />
      </filter>
    </svg>
  )
}
