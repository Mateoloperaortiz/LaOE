import { AppLink } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { BatchBar } from "@/shared/ui/BatchBar";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { Button, buttonClass } from "@/shared/ui/Button";
import { chipClass } from "@/shared/ui/Chip";
import { Checkbox, RadioGroup, Switch } from "@/shared/ui/Choice";
import { DetailPanel } from "@/shared/ui/DetailPanel";
import { ErrorSummary } from "@/shared/ui/ErrorSummary";
import { Field, Select, TextArea, TextInput } from "@/shared/ui/Field";
import { CheckIcon } from "@/shared/ui/icons/CheckIcon";
import { ChevronRightIcon } from "@/shared/ui/icons/ChevronRightIcon";
import { IdIcon } from "@/shared/ui/icons/IdIcon";
import { MaximizeIcon } from "@/shared/ui/icons/MaximizeIcon";
import { PencilIcon } from "@/shared/ui/icons/PencilIcon";
import { ListShortcuts } from "@/shared/ui/ListShortcuts";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { SplitView } from "@/shared/ui/SplitView";
import { EmptyState, ErrorState, LoadingState } from "@/shared/ui/States";
import { Surface } from "@/shared/ui/Surface";
import { WorkTable, type WorkTableDensity } from "@/shared/ui/WorkTable";

// Datos ficticios y cadenas fijas, como el resto de /marca. La URL lleva el estado.

/** id, nombre, comités, membresía, si activó su cuenta y su permanencia. */
const PEOPLE = (
  [
    ["valeria", "Valeria Ochoa Restrepo", "GEMIS", "Activa", true, 62],
    ["santiago", "Santiago Restrepo Zapata", "A3 · GEMIS", "Activo", true, 81],
    ["juliana", "Juliana Zapata Arango", "Agro", "En licencia", true, null],
    ["andres", "Andrés Gil", "Conexión", "Activo", false, 0],
    ["mariana", "Mariana López", "Visión", "Activa", true, 74],
    ["samuel", "Samuel Arango", "Pixel", "Activo", false, 20],
  ] as const
).map(([id, name, committees, membership, activated, permanence]) => ({
  id,
  name,
  committees,
  membership,
  activated,
  permanence,
}));

type DemoPerson = (typeof PEOPLE)[number];

export type WorkParams = {
  densidad?: string;
  orden?: string;
  dir?: string;
  registro?: string;
  hoja?: string;
};

function demoHref(
  params: WorkParams,
  change: Partial<Record<keyof WorkParams, string | null>>,
): string {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...params, ...change })) {
    if (value) next.set(key, value);
  }
  const query = next.toString();
  return `/marca${query ? `?${query}` : ""}#trabajo`;
}

function DensityNav({ params, density }: { params: WorkParams; density: WorkTableDensity }) {
  return (
    <nav aria-label="Densidad" className="flex gap-1.5">
      {(
        [
          ["comoda", "Cómoda"],
          ["compacta", "Compacta"],
        ] as const
      ).map(([value, label]) => (
        <AppLink
          key={value}
          href={demoHref(params, { densidad: value === "compacta" ? value : null })}
          scroll={false}
          aria-current={density === value ? "true" : undefined}
          className={chipClass({ area: "operacion", selected: density === value })}
        >
          {label}
        </AppLink>
      ))}
    </nav>
  );
}

function ActivationBadge({ activated }: { activated: boolean }) {
  return (
    <Badge tone={activated ? "exito" : "aviso"}>{activated ? "Activada" : "Sin activar"}</Badge>
  );
}

function PersonDetail({ person, closeHref }: { person: DemoPerson; closeHref: string }) {
  return (
    <DetailPanel
      title={person.name}
      eyebrow="Vista rápida"
      closeHref={closeHref}
      closeLabel="Cerrar la vista rápida"
    >
      <div className="flex flex-wrap gap-1.5">
        <ActivationBadge activated={person.activated} />
        <Badge>{person.membership}</Badge>
      </div>
      <dl className="m-0 grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-0.5">
          <dt className="text-etiqueta text-tinta-secundaria">Comités</dt>
          <dd className="m-0 font-medium">{person.committees}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-etiqueta text-tinta-secundaria">Permanencia</dt>
          <dd className="m-0 font-medium">
            {person.permanence === null ? "—" : `${person.permanence} % de 70 %`}
          </dd>
        </div>
      </dl>
      <Field id="nota-marca" label="Nota para GH" help="Queda en la línea de tiempo de la persona.">
        <TextArea id="nota-marca" name="nota" rows={3} />
      </Field>
      <Switch id="aviso-marca" name="aviso" label="Avisarle por correo" defaultChecked />
      <div className="flex flex-wrap gap-2">
        <Button area="operacion">
          <MaximizeIcon size={15} />
          Abrir la ficha
        </Button>
        <Button area="operacion" variant="secundaria">
          <PencilIcon size={15} />
          Editar
        </Button>
      </div>
    </DetailPanel>
  );
}

function TableSample({ params }: { params: WorkParams }) {
  const density: WorkTableDensity = params.densidad === "compacta" ? "compacta" : "comoda";
  const sortKey = params.orden === "permanencia" ? "permanencia" : "nombre";
  const dir: "asc" | "desc" = params.dir === "desc" ? "desc" : "asc";
  const sorted = [...PEOPLE].sort((a, b) => {
    const value =
      sortKey === "nombre"
        ? a.name.localeCompare(b.name, "es")
        : (a.permanence ?? -1) - (b.permanence ?? -1);
    return dir === "asc" ? value : -value;
  });
  const openPerson = PEOPLE.find((person) => person.id === params.registro);
  const sortFor = (key: "nombre" | "permanencia") => ({
    href: demoHref(params, { orden: key, dir: sortKey === key && dir === "asc" ? "desc" : "asc" }),
    direction: sortKey === key ? dir : null,
  });

  return (
    <div data-densidad="escritorio" className="fondo-sobrio flex flex-col gap-3 rounded-marco p-3">
      <p className="etiqueta-corta px-2 text-tinta-sobre-fondo">
        Operación · tabla de trabajo, vista dividida y lote
      </p>
      <section className="flex flex-col gap-4 rounded-marco border border-superficie-borde bg-superficie p-5 text-tinta sombra-flota">
        <ScreenHeader
          trail={[{ label: "Operación" }, { label: "Personas" }]}
          trailLabel="Ruta"
          title="Miembros · 2026-2"
          description={`${PEOPLE.length} personas en esta vista · J y K para moverte, X para marcar`}
          actions={<DensityNav params={params} density={density} />}
        />
        <ListShortcuts>
          <SplitView
            narrow="detail"
            list={
              <div className="flex flex-col gap-3">
                <WorkTable
                  caption="Personas de la vista Miembros · 2026-2"
                  density={density}
                  selection={{ form: "lote-marca", name: "ids", allLabel: "Seleccionar todas" }}
                  columns={[
                    { key: "nombre", label: "Persona", sort: sortFor("nombre") },
                    { key: "comites", label: "Comités" },
                    { key: "membresia", label: "Membresía" },
                    { key: "activacion", label: "Activación" },
                    {
                      key: "permanencia",
                      label: "Permanencia",
                      numeric: true,
                      sort: sortFor("permanencia"),
                    },
                  ]}
                  rows={sorted.map((person) => ({
                    id: person.id,
                    current: person.id === openPerson?.id,
                    selectLabel: `Seleccionar a ${person.name}`,
                    cells: {
                      nombre: (
                        <AppLink
                          href={demoHref(params, { registro: person.id })}
                          scroll={false}
                          className="font-semibold text-tinta no-underline hover:underline"
                        >
                          {person.name}
                        </AppLink>
                      ),
                      comites: person.committees,
                      membresia: person.membership,
                      activacion: <ActivationBadge activated={person.activated} />,
                      permanencia: person.permanence === null ? "—" : `${person.permanence} %`,
                    },
                  }))}
                />
                <BatchBar
                  form="lote-marca"
                  name="ids"
                  countLabel={{ one: "{n} seleccionada", other: "{n} seleccionadas" }}
                >
                  <Button area="operacion" size="compacto" onFloating>
                    Emitir enlaces de activación
                  </Button>
                  <Button area="operacion" size="compacto" variant="secundaria" onFloating>
                    Agregar etiqueta
                  </Button>
                </BatchBar>
              </div>
            }
            detail={
              openPerson ? (
                <PersonDetail
                  person={openPerson}
                  closeHref={demoHref(params, { registro: null })}
                />
              ) : null
            }
          />
        </ListShortcuts>
      </section>
    </div>
  );
}

function FieldsSample({ sheetHref }: { sheetHref: string }) {
  return (
    <div className="fondo-sobrio grid gap-4 rounded-marco p-4 lg:grid-cols-2">
      <div className="flex flex-col gap-3">
        <p className="etiqueta-corta text-tinta-sobre-fondo">Mi OE · campos sobre el fondo</p>
        <ErrorSummary
          title="Revisa dos datos"
          errors={[
            { field: "codigo-marca", message: "El código tiene 6 dígitos" },
            { field: "comite-marca", message: "Elige un comité" },
          ]}
        />
        <Field
          id="codigo-marca"
          label="Código de la reunión"
          help="Está en la pantalla de la reunión."
          error="El código tiene 6 dígitos. Míralo en la pantalla de la reunión."
        >
          <TextInput id="codigo-marca" name="codigo" inputMode="numeric" defaultValue="48219" />
        </Field>
        <Field id="comite-marca" label="Comité" error="Elige un comité.">
          <Select id="comite-marca" name="comite" defaultValue="">
            <option value="">Elige uno</option>
            <option value="gemis">GEMIS</option>
            <option value="pixel">Pixel</option>
          </Select>
        </Field>
        <Field id="nombre-marca" label="Nombre para mostrar">
          <TextInput id="nombre-marca" name="nombre" placeholder="Como te dicen en la OE" />
        </Field>
      </div>
      <Surface className="flex flex-col gap-2 p-5">
        <p className="titulo-tarjeta">Ajustes de avisos</p>
        <Switch
          id="push-marca"
          name="push"
          label="Avisos en el celular"
          help="Recordatorios de tus reuniones."
          defaultChecked
        />
        <Checkbox id="correo-marca" name="correo" label="Campañas por correo" />
        <RadioGroup
          legend="Cuándo recordarte"
          name="recordatorio-marca"
          defaultValue="vispera"
          options={[
            { value: "vispera", label: "La víspera" },
            { value: "dia", label: "El mismo día", help: "A las 7:00 a. m." },
          ]}
        />
        <AppLink href={sheetHref} scroll={false} className={buttonClass({ className: "mt-2" })}>
          <IdIcon size={18} />
          Registrar asistencia
        </AppLink>
      </Surface>
    </div>
  );
}

function StatesSample() {
  return (
    <div
      data-densidad="escritorio"
      className="fondo-sobrio grid gap-3 rounded-marco p-3 lg:grid-cols-3"
    >
      <p className="etiqueta-corta px-2 text-tinta-sobre-fondo lg:col-span-3">
        Estados de una pantalla · cargando, vacío y error
      </p>
      <Surface className="p-5">
        <LoadingState label="Cargando la bandeja" shape="tabla" rows={4} />
      </Surface>
      <Surface className="px-5">
        <EmptyState
          tone="exito"
          icon={<CheckIcon size={20} />}
          title="Estás al día"
          description="Cuando algo necesite tu revisión, aparece aquí."
        />
      </Surface>
      <Surface className="px-5">
        <ErrorState
          title="No cargó la bandeja."
          description="Puede ser la conexión. Intenta otra vez en un momento."
          action={
            <Button area="operacion" variant="secundaria">
              Intentar de nuevo
            </Button>
          }
        />
      </Surface>
    </div>
  );
}

function AttendanceSheet({ closeHref }: { closeHref: string }) {
  return (
    <BottomSheet
      title="Registrar asistencia"
      description="Reunión de GEMIS · hasta las 5:15 p. m."
      closeHref={closeHref}
      closeLabel="Cerrar"
    >
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {[
          "Escanear el QR de la reunión",
          "Escribir el código de 6 dígitos",
          "Mostrar mi carnet al anfitrión",
        ].map((option) => (
          <li key={option}>
            <button
              type="button"
              className="flex min-h-14 w-full items-center justify-between gap-3 rounded-control bg-relleno px-4 text-left font-semibold text-titulo"
            >
              {option}
              <ChevronRightIcon size={18} />
            </button>
          </li>
        ))}
      </ul>
    </BottomSheet>
  );
}

export function WorkComponents({ params }: { params: WorkParams }) {
  return (
    <div className="flex flex-col gap-4">
      <TableSample params={params} />
      <FieldsSample sheetHref={demoHref(params, { hoja: "asistencia" })} />
      <StatesSample />
      {params.hoja === "asistencia" ? (
        <AttendanceSheet closeHref={demoHref(params, { hoja: null })} />
      ) : null}
    </div>
  );
}
