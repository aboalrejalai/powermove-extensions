// __NAME__: an effect. It appears in the Effects browser; every setting can be keyframed.
type Json = any;

export function activate(api: Json) {
  api.effects.register({
    id: "__ID__.effect",
    label: "__NAME__",
    group: "Stylize",
    params: [
      { k: "amount", label: "Amount", def: 50, min: 0, max: 100, unit: "%" },
      { k: "tint", label: "Tint", type: "color", def: "#ff8a4c" },
    ],
    // The body of main() in GLSL ES 3.00. Colours arrive multiplied by their alpha,
    // so what is written to `o` has to be too.
    frag: `
      vec4 c = texture(u_tex, v_st);
      float light = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      o = vec4(mix(c.rgb, light * u_tint, u_amount / 100.0), c.a);
    `,
  });
  setTimeout(() => void api.workspace.closePanel("__ID__").catch(() => {}), 2000);
}
