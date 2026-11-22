/** Gráficos paramétricos SVG (generados en el build, sin JS en el cliente). */
export { svgOnda, type OndaOpciones, type UnidadOnda, UNIDADES_ONDA } from './onda.ts';
export { svgFasores, type FasoresOpciones, type VectorFasor } from './fasores.ts';
export {
  svgTrianguloPotencias, calcularPotencias, disenoTriangulo, type TrianguloOpciones, type UnidadPotencia,
} from './triangulo-potencias.ts';
export { svgCajaBornes, type CajaBornesOpciones, type Conexion, type TipoCaja } from './caja-bornes.ts';
export { svgCurvaDisparo, type CurvaDisparoOpciones, type TipoCurva } from './curva-disparo.ts';
export { revisarSvg, siguienteId } from './svg.ts';
export { formatearValor, formatearFijo, formatearAngulo } from './formato.ts';
