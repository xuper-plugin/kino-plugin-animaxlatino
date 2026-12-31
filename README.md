# Animax Latino

<img src="previews/1.jpg" width="280" alt="Animax Latino en Kino">

Plugin de [Kino](https://kinotvapp.github.io/kino-plugins/) para ver anime en español latino: series, películas y los últimos episodios.

## Qué trae

- **Pantalla propia** con Inicio, En Vivo, Series, Películas y Géneros.
- **Canales en vivo** de anime y caricaturas, también en la pestaña En vivo de Kino.
- **Varios servidores por episodio:** Kino abre el primero que funcione y deja los demás en el menú **Servidor**. En los ajustes eliges tu
  servidor preferido.
- **[Kino Resolver](https://github.com/xuper-plugin/kino-plugin-kino-resolver) (opcional):** si lo tienes, decide qué servidores probar primero. Sin él, el plugin funciona igual.

## Instalar

En Kino toca **Plugins ▸ Agregar plugins** y busca «Animax Latino», o toca **+** y pega la dirección de este repositorio. En la TV, la tienda está en
**Ajustes ▸ Plugins**.

Necesita Kino 0.9.93 o más nuevo. Al instalar, Kino muestra en rojo que puede abrir páginas web ocultas para encontrar el video y reproducir
video y canales desde cualquier servidor que indique.

La primera vez sale una invitación a apoyar el plugin. Es voluntaria: entras igual.

## Desarrollo

El código está en `src/` y `npm run build` lo empaqueta en `plugin.js`. `npm test` corre las pruebas.

No es un plugin oficial. No aloja video: solo muestra lo que entregan los sitios de donde lee.
