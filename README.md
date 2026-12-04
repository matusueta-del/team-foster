# team-foster
## Publicación y recuperación

Actualizá la versión visible en el diálogo `screenLock` de `index.html` al
preparar cada publicación con mejoras. Usá `AAAA.MM.DD.N` con la fecha de
Argentina. Empezá en 1 para cada fecha y subí el número si hay otra revisión
el mismo día.

Hacé los cambios en una rama y abrí un pull request a `main`. Revisá los
archivos cambiados, esperá «Verificar vistas de Team Foster» y probá la
versión de Cloudflare antes de fusionar. Las vistas previas pueden conectarse
a Supabase de producción porque el frontend usa la URL del proyecto de
producción. Para la verificación, usá una cuenta de prueba y evitá acciones
que cambien los datos de atletas o planes reales.

En Cloudflare, verificá el despliegue de producción después de fusionar
y comprobá Inicio y Plan en modo Atleta, Atletas en modo Administrador y
el menú Configuración en la cuenta de Desarrollador. Si hay una regresión,
en Workers & Pages → team-foster → Deployments se puede volver a una
versión anterior. La versión recuperada y verificada el 2 de diciembre
de 2026 fue `11316afa`, asociada al commit `da3f7f6`. Un rollback de
Cloudflare cambia el código servido. Las modificaciones en Supabase
se revisan por separado.
