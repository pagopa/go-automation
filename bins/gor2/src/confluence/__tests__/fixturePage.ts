/** A small page with the shapes the runbooks use: a table with headers, a macro and a changelog without headers. */
export const PAGE = [
  '<h2 local-id="h1">Casi noti</h2>',
  '<table ac:local-id="t1"><colgroup><col style="width: 100.0px;" /><col /></colgroup><tbody>',
  '<tr><th><p>Errore</p></th><th><p>Risoluzione</p></th></tr>',
  '<tr><td><p local-id="p1">Timeout verso l&rsquo;authorizer</p></td><td><p local-id="p2">Riavviare <strong>il</strong> servizio</p></td></tr>',
  '</tbody></table>',
  '<p local-id="p3">Nota finale</p>',
  '<ac:structured-macro ac:name="info" ac:macro-id="m1"><ac:parameter ac:name="title">Attenzione</ac:parameter><ac:rich-text-body><p>Info</p></ac:rich-text-body></ac:structured-macro>',
  '<h2 local-id="h2">Revisioni</h2>',
  '<table ac:local-id="t2"><tbody><tr><th><p><strong>01/12/2026</strong></p></th><td><p><ac:link><ri:user ri:account-id="acct-1" /></ac:link></p></td><td><p>Prima versione</p></td></tr></tbody></table>',
].join('');

/** The changelog author of the tests. */
export const AUTHOR = { accountId: 'acct-2', date: '09/12/2026' };
