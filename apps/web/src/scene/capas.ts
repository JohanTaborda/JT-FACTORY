// Capa HTML fija para las etiquetas de drei <Html>. Con un contenedor estable, las
// etiquetas no se vuelven a crear cuando el canvas conecta sus eventos.
export const capaEtiquetas: { current: HTMLElement } = { current: null as unknown as HTMLElement };
