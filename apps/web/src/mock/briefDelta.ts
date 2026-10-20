// Brief de ejemplo de la sección "El brief de Juan" del documento (página para Delta Airlines).
// Se copia tal cual; en la Etapa B lo arma Juan con Claude a partir de cada petición.
export const BRIEF_DELTA_XML = `<brief id="pet-0142" carril="nueva_funcion" area="producto">
  <enfoque>
    Aborda esto como experto en herramientas internas de recursos humanos para empresas
    con personal por turnos.
  </enfoque>

  <contexto>
    Johan, Gerente General de JT Factory, pide una aplicación web para Delta Airlines.
    Según Johan, Delta tiene problemas para gestionar las ausencias de su personal. Aún no
    sabemos cuáles son esos problemas en concreto (ver <supuestos> y <preguntas_abiertas>).
    En una aerolínea, una ausencia que se conoce tarde puede dejar un turno sin cubrir y
    afectar la operación; por eso lo más valioso es ver las ausencias a tiempo y saber
    qué turnos quedan sin cubrir.
  </contexto>

  <objetivo>
    Una aplicación web donde los empleados solicitan ausencias, sus jefes las aprueban y
    planeación ve a tiempo qué turnos quedan sin cubrir.
  </objetivo>

  <usuarios>
    1. Empleado: solicita una ausencia y consulta su estado y su saldo de días.
    2. Jefe de área: aprueba o rechaza, y ve el calendario de su equipo.
    3. Planeación y recursos humanos: ven todas las ausencias, los turnos sin cubrir y
       los reportes.
  </usuarios>

  <alcance>
    1. Solicitud de ausencia con tipo (vacaciones, incapacidad, permiso u otro), fechas,
       comentario y adjunto opcional.
    2. Aprobación o rechazo por el jefe, con motivo y aviso al empleado.
    3. Calendario del equipo con ausencias aprobadas y pendientes.
    4. Alerta a planeación cuando una ausencia deja un turno sin cubrir.
    5. Panel con ausencias por tipo, por área y por mes.
    6. Exportación de reportes a CSV.
  </alcance>

  <fuera_de_alcance>
    - Integración con nómina y con los sistemas internos de Delta: se hará cuando los
      conozcamos.
    - Aplicación móvil nativa: la web debe funcionar bien en el celular, que cubre la
      necesidad en esta versión.
    - Cálculo de días según la ley de cada país: requiere reglas que aún no tenemos.
  </fuera_de_alcance>

  <requisitos>
    1. Un empleado puede crear, ver y cancelar sus solicitudes pendientes.
    2. Cada solicitud llega al jefe del empleado y queda pendiente hasta que él decide.
    3. Una ausencia aprobada aparece en el calendario del equipo al instante.
    4. Si una ausencia aprobada deja un turno sin cubrir, planeación recibe una alerta.
    5. Cada rol ve solo lo que le corresponde.
  </requisitos>

  <criterios_de_aceptacion>
    - Dado un empleado con sesión iniciada, cuando envía una solicitud con fechas válidas,
      entonces la solicitud queda pendiente y su jefe la ve en su lista.
    - Dado un jefe con una solicitud pendiente, cuando la aprueba, entonces el empleado
      recibe el aviso y la ausencia aparece en el calendario del equipo.
    - Dada una ausencia aprobada que deja un turno sin cubrir, cuando se guarda, entonces
      planeación recibe una alerta con la fecha, el turno y el área.
    - Dado un empleado, cuando intenta ver las ausencias de otro empleado, entonces la
      aplicación se lo impide.
    - Dado planeación, cuando exporta el reporte del mes, entonces recibe un CSV con todas
      las ausencias del periodo.
  </criterios_de_aceptacion>

  <restricciones>
    - Las incapacidades son datos de salud: solo las ven el empleado, su jefe y recursos
      humanos, porque exponerlas tiene consecuencias legales. María Elena debe revisar
      este punto en la spec.
    - Usa un diseño neutro y sin el logo ni la marca de Delta hasta que el cliente
      entregue su identidad visual y autorice su uso.
    - Accesibilidad AA y navegación con teclado, porque la usará personal muy diverso.
    - Ve más allá de un formulario básico: el calendario y las alertas son lo que
      resuelve el problema, así que merecen el mayor cuidado de diseño.
  </restricciones>

  <material>
    Sin adjuntos ni repositorio. Es una aplicación nueva.
  </material>

  <supuestos>
    1. El piloto es para un solo grupo de personal, no para toda la aerolínea.
    2. Los turnos se cargan desde un CSV mientras no exista integración.
    3. Inicio de sesión con usuario y contraseña; el inicio de sesión corporativo queda
       para después.
    4. Interfaz en español e inglés.
  </supuestos>

  <preguntas_abiertas>
    1. ¿Qué grupo de personal de Delta usaría primero la aplicación?
    2. ¿Cuál es el problema principal hoy: ausencias que se conocen tarde, aprobaciones
       lentas o falta de reportes?
    3. ¿Tienen un sistema de turnos del que debamos leer los datos?
  </preguntas_abiertas>

  <ruta>
    1. Juan: brief (base).
    2. Jimena: investiga cómo gestionan las ausencias las empresas con personal por
       turnos (base; el enfoque cambia de demanda a contexto porque es un pedido de un
       cliente).
    3. Tiffanni y Carolina: spec y diseño (base).
    4. Sebastián: métrica de éxito (agregado: hay que medir si bajan los turnos sin
       cubrir).
    5. María Elena: revisión legal (agregado: las incapacidades son datos de salud).
    6. Johan aprueba la spec (base).
    7. Brayan y Desarrollo (base): Asley con el plan técnico; Andrés con el diseño de
       datos (técnico agregado: es una aplicación nueva con datos de ausencias y
       turnos); Johnatan y Camila con el backend y el frontend.
    8. Brayan, Samuel, Luisa y Johan fusiona el PR (base).
  </ruta>

  <entregable>
    La spec en docs/specs/pet-0142.md: problema, usuarios, alcance, fuera de alcance,
    requisitos, criterios de aceptación y la sección de diseño de Carolina. No escribas
    código en este paso.
  </entregable>

  <verificacion>
    Antes de terminar, revisa que cada requisito tenga al menos un criterio de aceptación
    y que nada de la spec contradiga las restricciones.
  </verificacion>
</brief>`;
