// Trazos en una cuadrícula de 24. Los de las pestañas se llaman como su pantalla.
const TRAZOS = {
  pedidos: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9.5 8h5M9.5 12h5',
  disponibles: 'M5 8h14l1 13H4zM8.5 11V7a3.5 3.5 0 0 1 7 0v4',
  cierre: 'M3 6h18v12H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M6.5 12h.01M17.5 12h.01',
  nuevo: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8v8M8 12h8',
  ventas: 'M4 20h16M7 20v-7M12 20V5M17 20v-10',
  reclamos: 'M4 4h16v13h-9l-4 4v-4H4zM12 7.5v3.5M12 14h.01',
  soporte: 'M4 14v-2a8 8 0 0 1 16 0v2M4 13h3v6H4zM17 13h3v6h-3zM20 19c0 2-2.5 2.5-6 2.5',
  contacto: 'M3 5h18v14H3zM3.5 6l8.5 7 8.5-7',
  solicitudes: 'M10 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M3 20c0-3.5 3-5 7-5s7 1.5 7 5M19 8v6M16 11h6',
  restaurantes: 'M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-5h4v5',
  repartidores: 'M6 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8M18 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8M6 17l3-7h6l3 7M9 10l4 7M13 6h2v4',
  clientes: 'M9 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M2 20c0-3.5 3-5 7-5s7 1.5 7 5M16 5.5a3.5 3.5 0 0 1 0 6.5M18.5 15.5c2 .7 3.5 2 3.5 4.5',
  tarifas: 'M3 4h8l10 10-7 7L4 11zM8 8.5h.01',
  reglas: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  cupones: 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zM10 9v.01M10 12v.01M10 15v.01',
  cortes: 'M4 6h16v15H4zM4 11h16M8 3v5M16 3v5M9 16l2 2 4-4',
  depositos: 'M3 7h18v10H3zM3 11h18M7 15h4',
  facturas: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7',
  reportes: 'M4 4v16h16M8 15l4-5 3 3 5-7',
  perfil: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 21c0-4 3.5-6 8-6s8 2 8 6',
  menu: 'M4 5h16M4 12h16M4 19h10',
  tienda: 'M3 4h18l-1 6a2.7 2.7 0 0 1-5.3 0 2.7 2.7 0 0 1-5.4 0A2.7 2.7 0 0 1 4 10zM5 13v7h14v-7',
  inicio: 'M3 11l9-8 9 8M5.5 9v11h13V9M10 20v-6h4v6',
  carrito: 'M2 4h3l2.5 11h10L20 7H6M9 18.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4M16.5 18.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4',
  buscar: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5 20 20',
  mapa: 'M12 21s7-6.5 7-11.5a7 7 0 0 0-14 0C5 14.5 12 21 12 21M12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5',
  // Categorías: el servidor guarda estos nombres (backend/prisma/seed.js).
  comida: 'M7 3v6M4.5 3v4a2.5 2.5 0 0 0 5 0V3M7 9.5V21M17 3c-2 1.5-3 4-3 7v3h3zM17 13v8',
  antojitos: 'M3 16a9 9 0 0 1 18 0zM8 12h.01M12 10.5h.01M16 12h.01',
  panaderia: 'M5 11a3.5 3.5 0 0 1 2-6h10a3.5 3.5 0 0 1 2 6v9H5zM10 9v4M14 9v4',
  bebidas: 'M6 7h12l-1.5 14h-9zM12 7l2-5h3M6.7 13h10.6',
  farmacia: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  foto: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5 5 5M15 8.5h.01',
  sinSenal: 'M3 3l18 18M2 9a15 15 0 0 1 5-3M11 5a15 15 0 0 1 11 4M5.5 13a9 9 0 0 1 4-2.2M15 11.2a9 9 0 0 1 3.5 1.8M12 18.5h.01',
  enviando: 'M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5',
  abajo: 'M6 9l6 6 6-6',
  salir: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4',
  volver: 'M20 12H4M11 5l-7 7 7 7',
  alerta: 'M12 4 2.5 20h19zM12 10v4.5M12 17.5h.01',
  ruta: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5',
  error: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7.5v5.5M12 16.5h.01',
  exito: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12.5l3 3 5-6',
}

/** Acompaña a un texto, así que los lectores de pantalla lo omiten. */
export default function Icono({ nombre }) {
  return (
    <svg className="icono" viewBox="0 0 24 24" aria-hidden="true">
      <path d={TRAZOS[nombre] ?? TRAZOS.tienda} />
    </svg>
  )
}
