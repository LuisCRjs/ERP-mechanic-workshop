/*
 * Lo que @types/pdfkit todavía no declara de pdfkit 0.21: las fuentes estándar
 * como módulos y `registerStdFonts`, necesarios para empaquetar pdfkit con esbuild.
 */
declare module 'pdfkit/standard-fonts/*' {
  const font: object
  export default font
}
