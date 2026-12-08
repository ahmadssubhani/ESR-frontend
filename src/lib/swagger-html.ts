// export const swaggerHtml = `<!DOCTYPE html>
// <html lang="en">
// <head>
//   <meta charset="utf-8" />
//   <title>ESR Mobile API Docs</title>
//   <meta name="viewport" content="width=device-width, initial-scale=1" />
//   <link rel="icon" type="image/png" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/favicon-32x32.png" />
//   <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui.css" />
//   <style>
//     html { box-sizing: border-box; overflow-y: scroll; }
//     *, *:before, *:after { box-sizing: inherit; }
//     body { margin: 0; background: #fafafa; }
//   </style>
// </head>
// <body>
//   <div id="swagger-ui"></div>
//   <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
//   <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui-standalone-preset.js"></script>
//   <script>
//     window.onload = function () {
//       window.ui = SwaggerUIBundle({
//         url: '/api/openapi.json',
//         dom_id: '#swagger-ui',
//         deepLinking: true,
//         persistAuthorization: true,
//         displayRequestDuration: true,
//         filter: true,
//         tryItOutEnabled: true,
//         docExpansion: 'list',
//         presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
//         layout: 'StandaloneLayout'
//       });
//     };
//   </script>
// </body>
// </html>`
export const swaggerHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>ESR Mobile API Docs</title>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="icon" type="image/png" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/favicon-32x32.png" />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui.css" />
  <style>
    html { box-sizing: border-box; overflow-y: scroll; }
    *, *:before, *:after { box-sizing: inherit; }
    body { margin: 0; background: #fafafa; }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui-standalone-preset.js"></script>
  <script>
    window.onload = function () {
      window.ui = SwaggerUIBundle({
        url: '/api/openapi.json',
        dom_id: '#swagger-ui',
        deepLinking: true,
        persistAuthorization: true,
        displayRequestDuration: true,
        filter: true,
        tryItOutEnabled: true,
        docExpansion: 'list',
        presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
        layout: 'StandaloneLayout',
        responseInterceptor: function (res) {
          try {
            var isAuth = res.url && (res.url.indexOf('/api/auth/login') !== -1 || res.url.indexOf('/api/auth/refresh') !== -1);
            if (isAuth && res.status === 200) {
              var body = typeof res.body === 'string' ? JSON.parse(res.body) : res.body;
              var token = body && (body.access_token || (body.session && body.session.access_token));
              if (token) window.ui.preauthorizeApiKey('bearerAuth', token);
            }
          } catch (e) {}
          return res;
        }
      });
    };
  </script>
</body>
</html>`