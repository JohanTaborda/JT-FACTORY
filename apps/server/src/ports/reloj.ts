// Puerto del reloj: la hora real de Bogotá, fija en las pruebas.
export interface Reloj {
  /** Ahora en Bogotá (AAAA-MM-DDTHH:mm). */
  ahora(): string;
  /** Milisegundos desde 1970, para esperas cortas como las del inicio de sesión. */
  ms(): number;
}
