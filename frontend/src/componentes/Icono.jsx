// Trazos en una cuadrícula de 24. Los de las pestañas se llaman como su pantalla.
const TRAZOS = {
  pedidos: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9.5 8h5M9.5 12h5',
  disponibles: 'M5 8h14l1 13H4zM8.5 11V7a3.5 3.5 0 0 1 7 0v4',
  cierre: 'M3 6h18v12H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M6.5 12h.01M17.5 12h.01',
  nuevo: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8v8M8 12h8',
  ventas: 'M4 20h16M7 20v-7M12 20V5M17 20v-10',
  reclamos: 'M4 4h16v13h-9l-4 4v-4H4zM12 7.5v3.5M12 14h.01',
  solicitudes: 'M10 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M3 20c0-3.5 3-5 7-5s7 1.5 7 5M19 8v6M16 11h6',
  restaurantes: 'M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-5h4v5',
  repartidores: 'M6 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8M18 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8M6 17l3-7h6l3 7M9 10l4 7M13 6h2v4',
  tarifas: 'M3 4h8l10 10-7 7L4 11zM8 8.5h.01',
  cortes: 'M4 6h16v15H4zM4 11h16M8 3v5M16 3v5M9 16l2 2 4-4',
  reportes: 'M4 4v16h16M8 15l4-5 3 3 5-7',
  cuenta: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 21c0-4 3.5-6 8-6s8 2 8 6',
  abajo: 'M6 9l6 6 6-6',
  salir: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4',
  volver: 'M20 12H4M11 5l-7 7 7 7',
  alerta: 'M12 4 2.5 20h19zM12 10v4.5M12 17.5h.01',
  error: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7.5v5.5M12 16.5h.01',
  exito: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12.5l3 3 5-6',
}

/** Acompaña a un texto, así que los lectores de pantalla lo omiten. */
export default function Icono({ nombre }) {
  return (
    <svg className="icono" viewBox="0 0 24 24" aria-hidden="true">
      <path d={TRAZOS[nombre]} />
    </svg>
  )
}
