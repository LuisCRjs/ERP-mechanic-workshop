/** PDF en la respuesta. `inline`: el navegador lo abre en una pestaña y desde ahí se descarga o imprime. */
export const pdfResponse = (pdf: Buffer, name: string) =>
  new Response(new Uint8Array(pdf), {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${name}.pdf"`,
      'cache-control': 'no-store',
    },
  })
