/** Rola o necessário para a lista recém-aberta aparecer inteira */
export const mostrarLista = (lista: HTMLElement | null) => lista?.scrollIntoView({ block: 'nearest' });
