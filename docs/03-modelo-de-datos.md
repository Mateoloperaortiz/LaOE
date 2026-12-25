# Modelo de datos

PostgreSQL en Railway, Drizzle con el esquema de cada módulo en `src/modules/<módulo>/schema.ts` ([ADR-032](adr/ADR-032-drizzle-y-esquema-por-modulo.md)). En SQL las tablas y columnas van en `snake_case` (`point_entry.check_in_id`) y en el código en `camelCase`; esta página usa los nombres del código. Convenciones: ids `cuid2`; identificadores públicos `nanoid` solo donde se exponen en URL o QR; timestamps `timestamptz` en UTC; fechas de término como `date`; JSON parseado con Zod en la frontera de lectura; sin borrado físico de personas (anonimización).

La correspondencia de este modelo con los Estatutos y el Reglamento Interno 2026, con lo que coincide, lo que decide distinto y lo que no modela, está en [18-revision-normativa-2026.md](18-revision-normativa-2026.md).

## Diagrama

```mermaid
erDiagram
  Person ||--o| Membership : "ciclo de vida"
  Person ||--o{ CommitteeMembership : "por termino"
  Committee ||--o{ CommitteeMembership : ""
  Term ||--o{ CommitteeMembership : ""
  CommitteeMembership ||--o{ CommitteeRoleAssignment : "cargos"
  Person ||--o{ Appointment : "cargos"
  EventEdition ||--o{ Appointment : "mesa directiva"
  MacroeventRole ||--o{ Appointment : ""
  Person ||--o{ Permission : "permisos"
  Person ||--o{ Interaction : "linea de tiempo"
  Person ||--o{ Consent : ""
  Person ||--o{ Task : ""
  Person ||--o{ OnboardingProgress : ""
  Document ||--o{ DocumentArticle : ""
  Organization ||--o{ OrganizationContact : ""
  Person ||--o{ OrganizationContact : ""
  Pipeline ||--o{ PipelineStage : ""
  Pipeline ||--o{ Card : ""
  Person ||--o{ Card : "postulacion"
  Organization ||--o{ Card : "patrocinio"
  Form ||--o{ Submission : ""
  Person ||--o{ Submission : ""
  EventEdition ||--o{ EditionRegistration : ""
  Person ||--o{ Request : "solicitudes"
  WorkGroup ||--o{ InternalCall : "convocatorias"
  InternalCall ||--o{ InternalCallEntry : ""
  Person ||--o{ InternalCallEntry : ""
  Organization ||--o{ Interaction : "notas"
  Event ||--o{ EventEdition : ""
  EventEdition ||--o{ Occasion : "sesiones"
  Term ||--o{ Occasion : ""
  Occasion ||--o{ CheckIn : ""
  Person ||--o{ CheckIn : ""
  CheckIn ||--o| PointEntry : "credito"
  Term ||--o{ PointEntry : "ledger"
  Term ||--o{ Challenge : "retos"
  Challenge ||--o{ ChallengeQuestion : "trivia"
  Challenge ||--o{ ChallengeParticipation : ""
  Person ||--o{ ChallengeParticipation : ""
  ChallengeParticipation ||--o{ ChallengeEvidenceFile : "imagenes"
  ChallengeParticipation ||--o| Reward : "premio"
  CheckIn ||--o| Reward : "impulsado"
  Reward ||--o{ PointEntry : "CHALLENGE y BOOST"
  Person ||--o{ BoosterItem : "inventario"
  BoosterItem ||--o| Reward : "consumo"
  Challenge ||--o{ BoostCampaign : ""
  Occasion ||--o{ BoostCampaign : ""
  BadgeDefinition ||--o{ Achievement : ""
  Person ||--o{ Achievement : "coleccion"
  Achievement ||--o| BoosterItem : "otorga"
  Occasion ||--o{ CommitteeParticipation : "score"
  Term ||--o| TermStanding : "cierre"
  Term ||--o{ AssemblyRequirement : "ajustes"
  Person ||--o{ AssemblyRequirement : ""
  Campaign ||--o{ Message : ""
  Campaign ||--o{ CampaignRecipient : ""
  EmailTemplate ||--o{ Campaign : ""
  Segment ||--o{ Campaign : ""
  Person ||--o{ Message : ""
  Person ||--o{ PushSubscription : ""
  Person ||--o| NotificationPreference : ""
  Person ||--o| CalendarToken : ""
  Person ||--o| CarnetToken : "billeteras"
  Person ||--o{ WalletPass : "pases"
  Occasion ||--o{ OccasionSurveyInvite : ""
  Occasion ||--o{ OccasionSurveyResponse : "anonimas"
  Person ||--o{ Session : ""
  Term ||--o{ PermanenceRule : "criterios"
  Term ||--o{ WorkGroup : ""
  WorkGroup ||--o{ WorkGroupMembership : ""
  Person ||--o{ WorkGroupMembership : "evaluacion"
  Person ||--o{ PermanenceSnapshot : "permanencia"
  Person ||--o{ PermanenceDecision : "cierre"
  Person ||--o{ LeaderScore : ""
  Person ||--o{ Recognition : ""
```

## Modelos por módulo

### identity

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `Session` | `personId`, `tokenHash` único, `expiresAt`, `userAgent`, `ip`, `lastSeenAt` | 90 días, renovable; se destruye al cambiar estado o correo |
| `OtpChallenge` | `email`, `codeHash`, `expiresAt`, `attempts`, `maxAttempts`, `consumedAt`, `ip` | 10 minutos, 5 intentos; rate limit contando filas y tope acumulado sumando `attempts`; un correo de afuera deja un reto señuelo (ADR-113) |
| `LoginAttempt` | `email`, `ip`, `succeeded`, `createdAt` | Límites del ingreso por contraseña (ADR-051): 10 fallos por correo y 30 por IP cada 15 minutos, contando filas. La columna `email` tiene dos lecturas: el correo normalizado de un ingreso sin sesión, o la clave `PERSON:<id>` de quien ya tiene sesión y prueba su contraseña en el paso de seguridad o al cambiarla ([ADR-114](adr/ADR-114-reglas-de-seguridad-privacidad-e-integridad.md) regla 2). Las separa una convención: un correo normalizado nunca lleva mayúsculas (DT-110 del [ledger](20-deuda-tecnica.md)). La depuración diaria borra las filas pasado un día |
| `Permission` | `personId`, `code` (`ADMIN`, `COMMITTEE_LEADER`, `BOARD`), `committeeId?`, `grantedById` | Unique parcial por (persona, código, comité); `BOARD` se otorga con los cargos de junta y da acceso al panel de la junta |
| `CalendarToken` | `personId` único, `token` único (24 bytes aleatorios en base64url, en claro), `createdAt`, `lastUsedAt?` | Capacidad de solo lectura sobre la agenda propia para `GET /api/ics/mi-agenda.ics?t=…`; regenerarlo invalida el anterior ([ADR-038](adr/ADR-038-comunicaciones-y-pwa-fase-6.md)) |
| `CarnetToken` | `personId` único (cascade), `token` único (`oe2.` + 24 bytes aleatorios base64url, en claro), `walletEpoch`, `revision` desde 1, `createdAt`, `lastUsedAt?` | QR persistente de billetera. La generación debe coincidir con `Membership.walletEpoch`; rotar cambia token/revisión y audita sin guardar el secreto en el evento. Lectura asíncrona por `readCarnet` ([ADR-040](adr/ADR-040-carnet-en-billeteras-fase-8.md)) |

### people

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `Person` | `email` único en minúsculas, `kind` (`STUDENT`, `EXTERNAL`), `stage`, `firstName`, `lastName`, `fullName` (compuesto), `preferredName?`, `phone?`, `personalEmail?`, `program?`, `photoAssetId?`, `source` (`ADMIN`, `ROSTER`, `FORM`, `GHPOINTS`, `BOOTSTRAP`), `sessionsRevokedAt?`, `deletionRequestedAt?`, `anonymizedAt?`, `legacyId?` | Búsqueda con `pg_trgm` sobre nombre y correo; `personalEmail` es contacto (egresados y externos), nunca identidad de acceso; `photoAssetId` apunta a un `MediaAsset` y lo valida el dominio (sin clave foránea: la habría entre `people` y `content` en ciclo); `sessionsRevokedAt` invalida las sesiones anteriores al cambiar estado o correo ([ADR-034](adr/ADR-034-personas-y-mi-oe-fase-2.md)); `deletionRequestedAt` y `anonymizedAt` registran la eliminación a pedido; `legacyId` es el id de `Member` en GHPOINTS |
| `Membership` | `personId` único, `status` (`ACTIVE`, `ON_LEAVE`, `HONORARY`, `INACTIVE`), `firstTermId`, `lastTermId?`, `leaveUntil?` (regreso previsto de la licencia, obligatorio al pasar a `ON_LEAVE`, desde mañana y hasta un año, Est. art. 5.4; el programado diario abre una tarea a GH cuando vence sin regreso y al volver a `ACTIVE` se copia al término actual la última condición fijada, Est. art. 11.3 y 5 par. 2; [ADR-060](adr/ADR-060-alineacion-con-la-normativa-2026.md) regla 10), `endedAt?`, `walletEpoch` (0 por defecto), `endReason?` (`GRADUATION`, `RESIGNATION`, `PERMANENCE`, `EXPULSION`, `STUDENT_STATUS_LOST`, `OTHER`; una membresía terminada por `EXPULSION` no se reactiva, [ADR-060](adr/ADR-060-alineacion-con-la-normativa-2026.md) regla 3) | Una por persona; baja/anonimización incrementan `walletEpoch` en la misma transacción y reactivar no lo reduce (ADR-040); al terminar, el perfil pasa a egresado y se depura lo que no es historia ([ADR-030](adr/ADR-030-perfil-de-egresado.md)) |
| `MembershipEvent` | `membershipId`, `from`, `to`, `reason`, `actorId`, `at` | Historial de estados |
| `Committee` | `slug` único, `name`, `status` (`ACTIVE`, `INACTIVE`, `ON_TRIAL`), `trialStartsOn?`, `trialEndsOn?`, `deactivatedOn?`, `color`, `logoKey`, `presentation`, `contactUrl`, `publicationStatus`, `legacyId?` | Los 21 logos viven en `public/logos/committees`; `legacyId` es el id en GHPOINTS. `ON_TRIAL` es el periodo de prueba de un comité creado o reactivado (seis meses, ampliables a un año) y `deactivatedOn` cuándo la junta lo desactivó; la viabilidad (direcciones, miembros fuera de la mesa, faltas a la asamblea, evento propio y los criterios de la prueba) se deriva en `participation.listCommitteeViability` para el tablero y la cabecera (Regl. art. 25 y 26; [ADR-060](adr/ADR-060-alineacion-con-la-normativa-2026.md) regla 8) |
| `CommitteeMembership` | `personId`, `committeeId`, `termId`, `roleCode` (cargo principal derivado de `CommitteeRoleAssignment`; `MIEMBRO` si no hay), `transferredIn`, `joinedAt?`, `leftAt?` | Unique por (persona, comité, término); 1 a 3 activas para activos; `transferredIn` marca una transferencia interna (umbral 70 % en ese comité); los cargos viven en `CommitteeRoleAssignment` y `roleCode` se recalcula en cada escritura hasta retirarlo ([ADR-058](adr/ADR-058-direccion-del-comite-por-areas.md)) |
| `CommitteeRoleAssignment` | `membershipId`, `personId`, `committeeId`, `termId`, `roleCode`, `coDirector`, `startedAt`, `endedAt?` | Un cargo de la pertenencia, titular o codirección; `personId`, `committeeId` y `termId` se copian de la pertenencia para los índices; cerrar la pertenencia cierra sus cargos ([ADR-058](adr/ADR-058-direccion-del-comite-por-areas.md)) |
| `CommitteeRole` | `code` único, `label`, `isLeadership`, `required`, `capabilities[]`, `order`, `retired`, `replacedByCode?` | Catálogo: `GENERAL`, `FINANCIERO`, `MERCADEO`, `RELACIONES_PUBLICAS`, `LOGISTICA` y `GESTION_HUMANA` son la dirección de la mesa 2026 (`isLeadership`); `PUBLICIDAD` sigue como dirección pero retirado (`retired`) y reemplazado por `MERCADEO` (`replacedByCode`): no se nombra nuevo y el roster lo traduce; `GENERAL` y `FINANCIERO` obligatorios (`required`), cada uno con sus capacidades (`ROSTER`, `DIRECTION`, `PERMANENCE`, `OCCASIONS`, `EVENTS`, `BOARD`, `PROFILE`, `PARTNERS`, `FINANCE`; Logística incluye `ROSTER`); `MIEMBRO` sin ninguna; editable por GH desde `/admin/cargos` ([ADR-058](adr/ADR-058-direccion-del-comite-por-areas.md), [ADR-060](adr/ADR-060-alineacion-con-la-normativa-2026.md) regla 4) |
| `MembershipTerm` | `personId`, `termId`, `committeeId?`, `probation`, `reportAsVeteran`, `reason?`, `decidedById?`, `academicVerifiedOn?`, `academicVerifiedById?` | Condición de la persona en el término: periodo de prueba (umbral 80 %). Sin comité aplica a todos sus comités (roster o ADMIN); con comité solo a ese (el cierre, para el comité donde quedó en la banda, o ADMIN). `reportAsVeteran` hace que la mesa de un comité nuevo o reactivado se reporte como activa aunque sea nueva (Est. art. 5 par. 1). Unique parcial por (persona, término) sin comité y por (persona, término, comité) con comité ([ADR-056](adr/ADR-056-alta-y-condicion-del-semestre-desde-la-persona-360.md), [ADR-060](adr/ADR-060-alineacion-con-la-normativa-2026.md) regla 2) |
| `Appointment` | `personId`, `kind` (`PRESIDENT`, `VP_GH`, `VP_PUBLIC_RELATIONS`, `VP_ADMIN`, `VP_FINANCE`, `VP_COMMUNICATIONS`, `GH_HEAD`, `GH_DIRECTOR`, `MACROEVENT_DIRECTOR`, `OTHER`), `committeeId?`, `termId`, `editionId?`, `roleCode?`, `coDirector`, `title?` | Cargo de junta o de GH, visible y con historia; el líder de comité no es un `Appointment` sino `CommitteeMembership.roleCode = GENERAL` ([ADR-034](adr/ADR-034-personas-y-mi-oe-fase-2.md)); los cargos de junta lideran los comités de trabajo y los de GH evalúan grupos. Un `MACROEVENT_DIRECTOR` lleva la edición y el cargo del catálogo (check: solo ese tipo los tiene): un titular y una codirección por cargo y edición, y una persona por edición (uniques parciales); se nombra desde la edición, no desde la Persona 360, y se etiqueta "{cargo} · {edición}" ([ADR-060](adr/ADR-060-alineacion-con-la-normativa-2026.md) regla 9) |
| `MacroeventRole` | `code` único, `label`, `sortOrder` | Catálogo de la mesa directiva de un macroevento sembrado por la migración `0022`: `GENERAL`, `LOGISTICA`, `FINANZAS`, `MERCADEO`, `PUBLICIDAD`, `GESTION_HUMANA`, `THE_GAMES`, `CARNIVAL`, `SEGURIDAD`, `AGENDA_ACADEMICA` (Regl. art. 42 a 44; Est. art. 52 a 56) |
| `Consent` | `personId`, `purpose` (`MEMBERSHIP`, `COMMUNICATIONS`, `DIRECTORY_PHOTO`, `MEMORIAL`, `DATA_PROCESSING`), `policyVersion`, `acceptedAt`, `source` (`FORM`, `IMPORT`, `ADMIN`, `SELF`), `ip?`, `revokedAt?` | Una fila por aceptación; revocar estampa `revokedAt`; un solo consentimiento vivo por persona y propósito; `MEMORIAL` habilita la galería de egresados; `DATA_PROCESSING` es la casilla T-154 de un formulario público, con fuente `FORM` e IP ([ADR-037](adr/ADR-037-admision-aliados-y-contactos-fase-5.md)) |
| `Sanction` | `personId`, `termId`, `committeeId?`, `kind` (`WARNING`, `MINOR`, `MAJOR`, `SUSPENSION`, `OFFICE_BAN`), `cause`, `reference?`, `occurredOn`, `suspendedFrom?`, `suspendedUntil?`, `expiresOn`, `issuedById?`, `revokedAt?`, `revokedById?`, `revokeReason?` | Faltas y sanciones del Reglamento (cap. 9 y Anexo 1): un llamado de atención suspende derechos y beneficios 7 días y una falta leve 20, una suspensión explícita dura hasta un mes, una falta grave no suspende pero advierte, la inhabilidad para cargos dura un año y toda falta vence al año (fechas derivadas al registrar); la registra ADMIN desde la Persona 360 o quien tiene `PERMANENCE` desde su comité (solo llamados y faltas), se revoca con motivo, y sus efectos los leen `crm` (sin reconocimientos con derechos suspendidos), `permanence` (falta grave más otra sanción viva propone la expulsión) y `people` ([ADR-060](adr/ADR-060-alineacion-con-la-normativa-2026.md) regla 6) |
| `CommitteeRepresentative` | `committeeId`, `termId`, `personId`, `role` (`TITULAR`, `SUPLENTE`) | Representante y suplente del comité ante la Asamblea Directiva (Est. art. 16.2 y 33.3; Regl. art. 14): miembros activos del comité en el término, uno por rol y una persona por comité y término; los nombra quien tiene `ROSTER` o ADMIN ([ADR-060](adr/ADR-060-alineacion-con-la-normativa-2026.md) regla 7) |

### crm

Importa `people`, `terms`, `content`, `system` y, desde la fase 5, `forms` ([ADR-037](adr/ADR-037-admision-aliados-y-contactos-fase-5.md)); `permanence` no lo importa ni él a `permanence`: las convocatorias entran al grupo por outbox.

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `Organization` | `name`, `kind` (`COMPANY`, `EAFIT_UNIT`, `STUDENT_GROUP`, `OTHER`), `website?`, `notes?` Markdown, `createdById?` | Nombre único sin distinguir mayúsculas; búsqueda con `pg_trgm`; línea de tiempo por `Interaction.organizationId` ([ADR-037](adr/ADR-037-admision-aliados-y-contactos-fase-5.md)) |
| `OrganizationContact` | `organizationId`, `personId`, `role?`, `isPrimary` | Unique por (organización, persona); un principal por organización; la persona es `kind = EXTERNAL` y nunca inicia sesión |
| `Pipeline` | `name`, `kind` (`ADMISSION`, `SPONSORSHIP`, `CUSTOM`), `isArchived`, `createdById?` | Crearlo siembra la plantilla de etapas de su tipo |
| `PipelineStage` | `pipelineId`, `name`, `sortOrder`, `isWon`, `isLost` | Nunca ganada y perdida a la vez; se renombran y reordenan desde el kanban |
| `Card` | `pipelineId`, `stageId`, `personId?`, `organizationId?`, `editionId?`, `submissionId?`, `ownerId?`, `title`, `fields` JSON, `amount?`, `dueAt?`, `enteredStageAt`, `closedAt?`, `createdById?` | Exactamente uno de `personId` u `organizationId`; una tarjeta por respuesta (`submissionId` único parcial); `closedAt` se estampa al llegar a una etapa ganada o perdida y se limpia al volver; en admisión la persona pasa a `APPLICANT` al entrar y a `MEMBER` con "dar de alta", que mueve la tarjeta a la etapa ganada en la misma transacción |
| `Interaction` | `personId?`, `organizationId?`, `kind`, `occurredAt`, `actorId?`, `refType?`, `refId?`, `summary`, `body?`, `metadata` JSON, `editedAt?` | Al menos un sujeto; automáticas inmutables, escritas por el handler `crm.timeline` a partir de los eventos del outbox con `refType = 'outbox'` y `refId` único (idempotencia); notas (`kind = NOTE`) editables por su autor |
| `Task` | `title`, `kind` (`GENERAL`, `DELETION_REQUEST`, `REQUEST`, `COMMITTEE_REMOVAL`, `LEAVE_EXPIRED`), `assigneeId?`, `dueAt?`, `status` (`OPEN`, `DONE`), `personId?`, `organizationId?`, `cardId?`, `reasonKey?`, `createdById`, `completedAt?`, `completedById?` | Una tarea sin responsable la ven todos los ADMIN; la solicitud de eliminación vence a `privacy.deletionDays` días hábiles y la solicitud de miembro a `requests.taskDays`; `reasonKey` es el motivo y el sujeto de una tarea que abrió el sistema, con una sola abierta por clave ([ADR-115](adr/ADR-115-reglas-de-campanas-y-tareas-de-gh.md) regla 9), y es nula en las creadas a mano |
| `Tag` / `PersonTag` / `OrganizationTag` | `name` único (sin distinguir mayúsculas) | Las tablas `tag`, `person_tag` y `segment` viven en el esquema de `people`, porque el listado y los exportes de personas las necesitan y `people` no depende de `crm` ([ADR-034](adr/ADR-034-personas-y-mi-oe-fase-2.md)); `organization_tag` vive en `crm` y apunta a `tag` |
| `Segment` | `name`, `filter` JSON (etapas, estados, ingreso, comités, cargos, etiquetas, consentimiento, programa), `createdById` | El filtro se valida con Zod al leer y se evalúa en SQL sobre el término actual; el export de sus personas pasa por `/api/export/personas?segmento=` con step-up |
| `Request` | `personId`, `kind` (`LEAVE`, `RESIGNATION`, `TRANSFER`, `EXCUSE`), `termId`, `occasionId?` (solo excusas), `payload` JSON (licencia: motivo y hasta cuándo; retiro: motivo, consentimientos de galería y contacto y correo personal; cambio de comité: comités que deja, comités a los que entra y motivo; excusa: ocasión, causal del Anexo 1, motivo y soporte opcional), `status` (`PENDING`, `APPROVED`, `REJECTED`, `WITHDRAWN`), `taskId?`, `decidedById?`, `decidedAt?`, `reason?` | Una pendiente por persona y tipo, y una excusa pendiente por persona y ocasión; rechazar exige motivo; aprobar ejecuta en la misma transacción el comando de `people` (licencia, baja con motivo retiro, o comités del término siguiente con `transferredIn`) o el check-in excusado de `participation`; nada cambia antes ([ADR-037](adr/ADR-037-admision-aliados-y-contactos-fase-5.md), [ADR-060](adr/ADR-060-alineacion-con-la-normativa-2026.md) regla 5) |
| `InternalCall` | `termId`, `groupId`, `formId?`, `title`, `description?`, `opensAt`, `closesAt`, `capacity?`, `selection` (`FIRST_COME`, `MANUAL`), `status` (`DRAFT`, `OPEN`, `CLOSED`), `createdById?` | Ligada a un `WorkGroup`; `closesAt` posterior a `opensAt`; la crea ADMIN o el líder del grupo ([ADR-037](adr/ADR-037-admision-aliados-y-contactos-fase-5.md)) |
| `InternalCallEntry` | `callId`, `personId`, `submissionId?`, `status` (`APPLIED`, `ACCEPTED`, `WAITLISTED`, `REJECTED`), `decidedById?`, `decidedAt?`, `note?` | Unique por (convocatoria, persona); por orden de llegada queda aceptada hasta el cupo y en lista de espera después; la aceptación crea `WorkGroupMembership` por outbox |
| `OnboardingProgress` | `personId`, `termId`, `stepKey`, `doneAt?`, `source` (`AUTO`, `MANUAL`) | Unique por (persona, término, paso); los pasos viven en `AppConfig` (`onboarding.steps`, con la evidencia automática de cada uno); visible mientras la persona sea nueva |
| `Recognition` | `personId`, `kind` (`MEMBER_OF_MONTH`, `OTHER`, `OE_AWARD`), `award?` (categoría de Premios OE, Regl. art. 72, solo en `OE_AWARD`; [ADR-060](adr/ADR-060-alineacion-con-la-normativa-2026.md) regla 13), `committeeId?`, `termId`, `month?`, `title`, `announcementId?`, `grantedById` | Lo otorga el líder desde su tabla de permanencia o ADMIN; con consentimiento de directorio crea y publica en la misma transacción un anuncio de miembros con `committeeId` (cartelera del comité) e insignia en las tarjetas; sin consentimiento queda registrado sin publicarse; unique parcial por (término, comité, mes) para el destacado del mes ([ADR-036](adr/ADR-036-permanencia-fase-4.md)) |

### forms

Módulo propio desde la fase 5 ([ADR-037](adr/ADR-037-admision-aliados-y-contactos-fase-5.md)): importa `people`, `events`, `system` y `terms`; lo importa `crm` (validación de respuestas y `createSubmission` para las convocatorias). La tabla SQL de `Submission` es `form_submission`.

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `Form` | `slug` único, `title`, `description` Markdown, `audience` (`PUBLIC`, `MEMBERS`), `status` (`DRAFT`, `OPEN`, `CLOSED`), `opensAt?`, `closesAt?`, `maxSubmissions?`, `allowMultiple`, `consentRequired`, `thanks?` Markdown, `fields` JSON, `actions` JSON, `createdById?` | Campos tipados (`TEXT`, `TEXTAREA`, `EMAIL`, `PHONE`, `SELECT`, `MULTISELECT`, `CHECKBOX`, `DATE` y, desde la fase 6, `RATING` de 1 a 5) con clave única por formulario; nombre, apellido y correo son implícitos en los públicos; acciones `createPerson`, `pipelineId`, `editionId` y `tagIds` (pipeline y edición exigen crear la persona); abierto cuando está `OPEN`, dentro de la ventana y bajo el tope; consentimiento obligatorio en públicos |
| `Submission` | `formId`, `personId?`, `email`, `firstName?`, `lastName?`, `answers` JSON, `consentAcceptedAt?`, `policyVersion?`, `ip?`, `userAgent?` | Vincula o crea la persona por correo normalizado en la misma transacción; una por correo y formulario salvo `allowMultiple`; índice por IP y fecha para el rate limit; se borra al salir de la OE o al anonimizar |
| `EditionRegistration` | `editionId`, `personId`, `submissionId?`, `status` (`REGISTERED`, `CANCELLED`) | Unique por (edición, persona); nace de la acción `editionId` de un formulario abierto |

### events

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `Event` | `slug` único, `name`, `summary`, `description` Markdown, `audience`, `publicationStatus`, `coverAssetId?`, `sortOrder` | Identidad permanente; los cuatro macroeventos nacen publicados y sin ediciones en la migración `0003` ([ADR-033](adr/ADR-033-contenido-y-medios-fase-1.md)); `sortOrder` fija su orden en el inicio |
| `EventEdition` | `eventId`, `slug`, `name`, `description` Markdown, `startsAt`, `endsAt?`, `location`, `registrationUrl?`, `publicationStatus`, `coverAssetId?` | Unique por (evento, slug); `endsAt` posterior a `startsAt`; la inscripción propia no lleva columna: la resuelve la acción `editionId` del formulario abierto ([ADR-037](adr/ADR-037-admision-aliados-y-contactos-fase-5.md)) |
| `EditionCommittee` | `editionId`, `committeeId` | Organizadores; unique por par |

### terms

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `Term` | `code` único (`2026-2`), `semester` (1 o 2, derivado del código), `startsOn`, `endsOn`, `pointsClosedAt?`, `permanenceClosedAt?`, `requiredOrdinaryAssemblies`, `permanenceGeneralNominal` (50), `permanenceCommitteeNominal` (60) | Módulo propio sin dependencias, para que `people`, `crm` y `participation` lo importen sin ciclos ([ADR-035](adr/ADR-035-participacion-y-gh-points-fase-3.md)). El actual se deriva de la fecha; en los términos de segundo semestre la elección de junta es obligatoria; los nominales solo sirven para avisar en el editor; `permanenceClosedAt` se estampa al aplicar el cierre de permanencia, después del de puntos ([ADR-036](adr/ADR-036-permanencia-fase-4.md)) |

### participation

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `Occasion` | `publicId` único (10 caracteres `[0-9a-z]`), `termId`, `kind` (`ACTIVITY`, `ASSEMBLY`, `EDITION_SESSION`), `assemblyKind?` (`ORDINARY`, `BOARD_ELECTION`, `RUNOFF`; solo en asambleas), `category` (`INTEGRATION`, `ATHLETIC_MATCH`, `COMMITTEE_MEETING`, `TALK`, `WORKSHOP`, `SOCIAL`, `OTHER`, `INDUCTION`: inducción de nuevos, obligatoria para ellos, Regl. art. 48), `newMembersOnly`, `title`, `description` Markdown, `location`, `startsAt`, `endsAt?`, `checkInOpensAt`, `checkInClosesAt`, `points` (0 en asambleas), `approval` (`AUTO`, `MANUAL`), `requireRotatingCode` (apagado por defecto), `rotatingSecret?` (secreto por ocasión del que se deriva el código de 6 dígitos), `committeeId?`, `editionId?`, `status`, `cancelReason?`, `closedAt?`, `createdById`, `legacyId?` | `DRAFT → OPEN → CLOSED`; `CANCELLED` desde cualquiera con motivo revirtiendo los créditos vivos; fuera de `DRAFT` solo cambian título, descripción y lugar; un job cierra las abiertas 24 h después de vencida la ventana; `surveyFormId?` → `Form` de miembros: al cerrar se crean las invitaciones de la encuesta ([ADR-035](adr/ADR-035-participacion-y-gh-points-fase-3.md), [ADR-038](adr/ADR-038-comunicaciones-y-pwa-fase-6.md)) |
| `OccasionSurveyInvite` | `occasionId`, `personId`, `tokenHash` único, `sentAt?`, `answeredAt?` | Una por asistente aprobado al cerrar una ocasión con encuesta; única por (ocasión, persona); el token viaja solo en la URL del push; se borra al salir o anonimizarse ([ADR-038](adr/ADR-038-comunicaciones-y-pwa-fase-6.md)) |
| `OccasionSurveyResponse` | `occasionId`, `committeeId?` (copiado de la ocasión), `answers` JSON, `createdAt` | **Sin persona**: la respuesta anónima; los agregados por ocasión y comité muestran textos libres solo con 3 o más respuestas ([ADR-038](adr/ADR-038-comunicaciones-y-pwa-fase-6.md)) |
| `CheckIn` | `occasionId`, `personId`, `status` (`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`, `EXCUSED`), `source` (`SELF_QR`, `HOST`, `ADMIN`, `IMPORT`), `at`, `decidedById?`, `decidedAt?`, `reason?`, `legacyId?` | Unique por (ocasión, persona); `PENDING → APPROVED \| REJECTED \| EXCUSED`, `REJECTED → APPROVED \| EXCUSED`, `APPROVED → CANCELLED`, `CANCELLED → EXCUSED`; `EXCUSED` es la excusa válida aceptada, sin puntos, terminal ([ADR-060](adr/ADR-060-alineacion-con-la-normativa-2026.md) regla 5), y su `reason` lleva la causal y el texto de la persona, que se vacía al anonimizarla y no se escribe si ya lo estaba ([ADR-114](adr/ADR-114-reglas-de-seguridad-privacidad-e-integridad.md) regla 4); la IP queda en la auditoría, no aquí |
| `PointEntry` | `personId`, `termId`, `checkInId?`, `wordleGameId?` único, `game2048RunId?` único, `sudokuRunId?` único, `rewardId?`, `kind` (`CHECKIN`, `ADJUSTMENT`, `REVERSAL`, `LEGACY`, `WORDLE`, `CHALLENGE`, `BOOST`, `GAME2048`, `SUDOKU`), `points` (≠ 0), `reason`, `reversalOfId?` único, `createdById?`, `legacyType?`, `legacyId?` | Append-only; CHECKIN nace junto a la asistencia, WORDLE junto a la victoria (1 a 6 puntos; ADR-041), GAME2048 junto a la primera partida del día que alcanza un umbral (1 a 6 puntos; [ADR-075](adr/ADR-075-biblioteca-de-juegos-y-2048.md)), SUDOKU junto al primer tablero resuelto del día (2, 4 o 6 puntos según la dificultad, o la mitad con ayudas; [ADR-078](adr/ADR-078-sudoku-con-solucion-en-el-servidor.md)) y CHALLENGE (base) y BOOST (extra, 1 a 20 cada uno) al confirmar un `Reward` ([ADR-067](adr/ADR-067-retos-boosters-y-coleccion.md)) |
| `WordleGame` | `personId`, `termId`, `day`, `answer` privada, `dictionaryVersion`, `rulesVersion`, `status` (`IN_PROGRESS`, `WON`, `LOST`, `EXPIRED`), `completedAt?` | Únicas persona/día y respuesta/día de Colombia; no se crea con GET; respuesta visible únicamente al terminar o vencer |
| `WordleAttempt` | `gameId`, `ordinal` (1 a 6), `requestId`, `guess`, `feedback` JSON | Únicas partida/ordinal y partida/requestId; pistas por letra guardadas en servidor |
| `Game2048Run` | `personId`, `termId`, `day`, `seed` privada, `rulesVersion`, `status` (`IN_PROGRESS`, `FINISHED`, `EXPIRED`), `startRequestId`, `finishRequestId?`, `moves?`, `moveCount`, `score`, `maxTile`, `creditedAt?`, `creditedPoints?`, `finishedAt?` | Partidas ilimitadas y una sola abierta por persona; el servidor rejuega `moves` desde `seed` y de ahí sale `score`; acredita la primera del día que alcanza un umbral ([ADR-075](adr/ADR-075-biblioteca-de-juegos-y-2048.md)); la semilla solo sale a su dueño mientras la partida esté abierta |
| `SudokuRun` | `personId`, `termId`, `day`, `seed` privada, `rulesVersion`, `difficulty` (`EASY`, `MEDIUM`, `HARD`), `assisted`, `givens`, `solution` privada, `status` (`IN_PROGRESS`, `SOLVED`, `ABANDONED`, `EXPIRED`), `startRequestId`, `finishRequestId?`, `creditedAt?`, `creditedPoints?`, `finishedAt?` | Partidas ilimitadas y una sola abierta por persona; el servidor genera el tablero y al cerrar compara la cuadrícula con `solution`; acredita el primer tablero resuelto del día ([ADR-078](adr/ADR-078-sudoku-con-solucion-en-el-servidor.md)); la semilla no sale nunca y la solución solo viaja a su dueño en modo con ayudas mientras la partida esté abierta |
| `CommitteeParticipation` | `occasionId`, `committeeId`, `termId`, `eligible`, `present`, `rate`, `smoothedRate`, `frozenAt?`, `computedAt` | Unique por (ocasión, comité); cruda y suavizada con `k = 5` (ADR-024); solo comités con elegibles; `eligible` se congela al cerrar la ocasión |
| `TermStanding` | `termId` único, `topNew` JSON, `topVeteran` JSON, `topCommittees` JSON, `topGamer` JSON, `stats` JSON | Snapshot al cerrar puntos, con ids y nombre congelado (anonimizar lo reemplaza por T-223). El cierre gamer nuevo guarda puntos/participaciones/días y `stats.gamerRankingMetric=POINTS`, con posiciones completas también fuera del top 10. La foto anterior con `stats.gamerPositions` conserva PARTICIPATIONS y puntos nulos; sin foto gamer conserva clasificación no disponible. No se recalcula un cierre con la métrica actual (ADR-131 y ADR-133) |
| `AssemblyRequirement` | `termId`, `personId`, `requiredOrdinary`, `requiresBoardElection`, `requiresRunoff`, `adjustedReason`, `adjustedById?` | Unique por (término, persona); **solo se materializa para ajustes** (ADMIN con motivo): el requisito por defecto se deriva del término (una ordinaria; elección y todas las vueltas adicionales no canceladas cuando existen, en cualquier semestre). `requiresRunoff` exige o exime de todas las vueltas; cada una se cumple con su propia asistencia completa o excusa aceptada ([ADR-147](adr/ADR-147-vueltas-adicionales-de-eleccion-obligatorias.md)). Faltar a una obligatoria propone salida de la OE en el cierre |
| `CommitteeAssemblyAttendance` | `occasionId`, `committeeId`, `termId`, `represented`, `excused`, `representedById?`, `computedAt` | Asistencia de cada comité con miembros activos a una asamblea cerrada: representado si su titular, su suplente o cualquier cargo de dirección vivo registró asistencia; con excusa si alguno de ellos tiene la excusa aceptada. Derivada por outbox al cerrar la asamblea y al decidir un check-in después; unique por (ocasión, comité). La escalera del término (primera falta sin voto, segunda sin voto en dos y falta leve, tercera desactivación; máximo dos con excusa) sale de estas filas (Regl. art. 65; [ADR-060](adr/ADR-060-alineacion-con-la-normativa-2026.md) regla 7) |
| `Challenge` | `termId`, `kind` (`PRESENTIAL`, `TRIVIA`, `EVIDENCE`), `status` (`DRAFT`, `PUBLISHED`, `CANCELLED`), `title`, `description` Markdown, `audience` (`ALL`, `NEW`, `VETERAN`, `COMMITTEES`), `audienceCommitteeIds` JSON, `opensAt`, `closesAt`, `basePoints` (0 a 20), `passPercent?` (solo trivia), `occasionId?` (solo presencial), `publishedAt?`, `publishedById?`, `cancelledAt?`, `cancelReason?`, `duplicatedFromId?`, `createdById?` | Programado, abierto y vencido se derivan de las fechas; publicar congela formato, preguntas, público, premio, umbral y ocasión; cancelar exige motivo y libera las pendientes ([ADR-067](adr/ADR-067-retos-boosters-y-coleccion.md)) |
| `ChallengeQuestion` | `challengeId`, `ordinal` (1 a 5), `prompt`, `options` JSON (2 a 6), `correctIndex` | Unique por (reto, ordinal); `correctIndex` es privado: solo sale en la proyección cuando el reto está cerrado o cancelado |
| `ChallengeParticipation` | `challengeId`, `personId`, `status` (`PENDING`, `COMPLETED`, `REJECTED`, `ANNULLED`), `requestId`, `submittedAt`, `answers?` JSON, `score?`, `passed?`, `evidenceText?`, `checkInId?`, `rewardId?`, `decidedById?`, `decidedAt?`, `reason?` | Unique por (reto, persona) y por (reto, `requestId`); la trivia bajo el umbral queda `REJECTED`; la presencial se completa en la transacción del check-in; la evidencia espera a GH |
| `ChallengeEvidenceFile` | `participationId`, `ordinal` (1 a 3), `objectKey` único (`evidence/<personId>/…`), `contentType`, `byteSize`, `status` (`PENDING`, `READY`, `FAILED`), `error?` | Fuera de `MediaAsset`; `objectKey` conserva la clave original para idempotencia; el job quita metadatos en `evidence/processed/<fileId>.webp` y deja `READY` (ADR-068); se sirve solo al autor o ADMIN por `/api/retos/evidencia/[id]`; se borra al anonimizar |
| `Reward` | `personId`, `termId`, `source` (`CHALLENGE`, `CHECKIN`), `participationId?` único, `checkInId?` único, `basePoints`, `personalPercent` (0, 50, 100), `requestedPersonalPercent` (0, 50, 100), `campaignPercent` (0, 25, 50, 100), `campaignId?`, `boosterItemId?`, `baseGranted`, `extraPoints`, `status` (`RESERVED`, `GRANTED`, `RELEASED`, `REVERSED`), `dayKey`, `weekKey`, `capDaily`, `capWeekly`, `reservedAt`, `decidedAt?` | Día y semana de Colombia (lunes) y topes fijados al reservar; el cupo suma `RESERVED`, `GRANTED` y `REVERSED`; exactamente una fuente; `requestedPersonalPercent` guarda el booster pedido aunque no se consuma |
| `BoosterItem` | `personId`, `termId`, `kind` (`PLUS_50`, `PLUS_100`), `status` (`AVAILABLE`, `RESERVED`, `CONSUMED`, `REVOKED`), `expiresAt`, `sourceAchievementId?` único, `targetChallengeId?`, `targetOccasionId?`, `consumedRewardId?`, `grantedById?`, `grantReason?`, `revokedById?`, `revokedAt?`, `revokeReason?` | Un uso; vence al terminar el término de emisión (derivado); un booster por persona y objetivo mientras no esté `REVOKED`; nace de un nivel de insignia o de GH con motivo |
| `BoostCampaign` | `termId`, `name`, `percent` (25, 50, 100), `challengeId?` xor `occasionId?`, `startsAt`, `endsAt`, `status` (`ACTIVE`, `CANCELLED`), `createdById?` | Una fila por objetivo; si coinciden varias aplica la de mayor porcentaje vigente al reservar |
| `BadgeDefinition` | `code` único, `family` (`EN_PARCHE`, `EXPLORADOR`, `RELAMPAGO`, `PALABRA_A_PALABRA`, `SPECIAL`), `level` (1 a 3), `threshold?`, `name`, `description`, `unlockHint`, `active`, `specialChallengeId?`, `specialOccasionId?`, `termId?`, `createdById?` | Catálogo en datos sembrado en `0030`; unique por (familia, nivel) salvo ediciones especiales |
| `Achievement` | `personId`, `badgeId`, `unlockedAt`, `termId?`, `sourceKind`, `sourceRef?`, `historical`, `seenAt?`, `featuredPosition?` (1 a 3), `revokedAt?`, `revokeReason?` | Unique por (persona, insignia) viva y por (persona, posición destacada); el progreso no se guarda: se deriva de asistencias aprobadas, comités distintos, retos completados y Wordles ganados; `historical` no da booster ni push |
| `BadgeReconciliationRun` | `mode` (`DRY_RUN`, `APPLY`), `status` (`RUNNING`, `DONE`, `FAILED`), `cursor?`, `processed`, `unlocked`, `revoked`, `report` JSON, `startedById?`, `startedAt`, `finishedAt?`, `error?` | Reanudable por lotes de cien personas; repetible sin duplicar |

### permanence

Módulo propio desde la fase 4 ([ADR-036](adr/ADR-036-permanencia-fase-4.md)): importa `terms`, `people`, `participation`, `system` y `events`; nadie lo importa (los efectos salen por outbox). Los pesos y valores son `numeric(6,2)`.

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `PermanenceRule` | `termId`, `scope` (`GENERAL`, `COMMITTEE`), `committeeId?`, `key`, `label`, `description`, `weight`, `appliesTo` (`ALL`, `NEW`, `VETERAN`), `computation` (`CHECKIN_COUNT`, `CHECKIN_THRESHOLD`, `CHECKIN_RATE`, `GROUP_EVALUATED`, `COMPOSITE`, `LEADER_SCORE`, `MANUAL`), `params` JSON, `sortOrder` | Unique por (término, clave) en la general y por (término, comité, clave) en las de comité; `params` se valida con un esquema Zod por `computation` (filtro de ocasiones con categoría, tipo, comité, solo nuevos, ocasiones y esperadas; por asistencia; mínimo; tipo de grupo y modo fijo, por grupo o por tramos, con `alsoCounts` para los tipos que también cumplen el criterio ([ADR-071](adr/ADR-071-gt-de-macroevento-cumple-gap.md)); obligatorio); `weight` es el máximo del criterio; no se borra con puntajes o créditos |
| `PermanenceTable` | `termId`, `scope`, `committeeId?`, `lockedAt?`, `lockedById?`, `comment?`, `commentedById?`, `commentedAt?` | Bloqueo y comentario de GH por tabla; el líder no edita una tabla bloqueada, ADMIN sí; el editor avisa si la suma se aleja del nominal (50 general, 60 comité) sin bloquear |
| `LeaderScore` | `termId`, `personId`, `ruleId`, `value`, `note?`, `scoredById`, `scoredAt` | Para reglas `LEADER_SCORE`; `0 ≤ value ≤ weight`; nota obligatoria si el valor es menor al peso; escribe una interacción visible para la persona; unique por (regla, persona) |
| `WorkGroup` | `termId`, `kind` (`WORK_COMMITTEE`, `GT_MACROEVENT`, `GAP`, `GAP_OE`, `BARRA_BRAVA`, `NEW_MEMBER_TASK`), `name`, `code?` (CAP, CGH, CCM, CAE, CML, CAF, ATHLETIC), `editionId?`, `eventId?`, `leaderPersonId?`, `createdById?` | Los comités de trabajo son grupos, no `Committee`, y se siembran por término con líder por cargo de junta; el líder lo opera y los evaluadores evalúan al cerrar el semestre; unique parcial por (término, código) |
| `WorkGroupEvaluator` | `groupId`, `personId` | Director de GH del frente; GH principal para tareas de nuevos; capitán y DT para el Athletic; GH de turno para la barra brava; unique por par; da acceso a la bandeja de evaluaciones sin permiso técnico |
| `WorkGroupMembership` | `groupId`, `personId`, `joinedAt`, `leftAt?`, `evaluation` (`PENDING`, `GOOD`, `INSUFFICIENT`), `evaluatedById?`, `evaluatedAt?`, `note?` | Unique por (grupo, persona); `INSUFFICIENT` exige nota; la evaluación escribe una interacción |
| `ManualCredit` | `termId`, `personId`, `ruleId`, `value`, `reason`, `grantedById` | Solo para reglas `MANUAL`; `value ≤ weight`; upsert auditado por (regla, persona) |
| `PermanenceSnapshot` | `termId`, `personId`, `status`, `isNew`, `probation`, `expulsionWarning` (falta grave más otra sanción vivas al cerrar, ADR-060 regla 6), `generalTotal`, `generalMax`, `general` JSON (criterios generales con logrado, posible y detalle), `results` JSON (por comité: condición, umbral, parte del comité, total, posible, margen, estado abierto, estado final y criterios), `mandatory` JSON (requeridas, firmadas, cumplidas, perdidas, próximas; conteos opcionales de vueltas requeridas y firmadas), `computedAt`, `frozenAt?` | Unique por (término, persona); recalculado por outbox con clave por término o por persona y lock por término; un resultado por comité, sin comité principal; ids sin nombres; se congela al aplicar el cierre. Las fotos anteriores sin conteos de vueltas conservan el significado de sus booleanos, sin reconstruirse desde el calendario actual ([ADR-147](adr/ADR-147-vueltas-adicionales-de-eleccion-obligatorias.md)). La vista propia del miembro se calcula en vivo con la misma función mientras el término está abierto |
| `PermanenceDecision` | `termId`, `personId`, `committeeId?`, `proposed`, `decision` (`CONTINUES`, `PROBATION`, `EXIT_COMMITTEE`, `EXIT_OE`), `reason?`, `proposalReason?`, `decidedById`, `decidedAt`, `appliedAt?` | Solo decisiones confirmadas por GH (las propuestas se derivan del snapshot); una fila por comité y una por persona con `committeeId` nulo; `reason` obligatorio si difiere de la propuesta; `proposalReason` es el motivo automático con que el cierre propuso (0 a 5, en el orden de T-801), que se guarda al confirmar y es nulo en las confirmadas antes de la migración 0051 ([ADR-128](adr/ADR-128-reglas-de-correccion-del-decimosexto-ciclo.md) regla 1); `EXIT_OE` ejecuta "dar de baja", `PROBATION` escribe el `MembershipTerm` siguiente y `EXIT_COMMITTEE` estampa `leftAt`; las aplica un job reanudable |

### content

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `Page` | `slug` único, `title`, `body` Markdown, `status`, `audience` | La OE, Unirse y Privacidad nacen en borrador en la migración `0003`; una página en borrador muestra su título y "en preparación" |
| `Announcement` | `title`, `body` Markdown, `audience`, `committeeId?`, `publishedAt?`, `pinned`, `pushRequestedAt?`, `pushSentAt?`, `pushCount`, `createdById?` | Cartelera; es público cuando `audience = PUBLIC` y `publishedAt` ya pasó; fijados primero; con `committeeId` vive solo en la cartelera interna de ese comité ([ADR-036](adr/ADR-036-permanencia-fase-4.md)); el push se pide una sola vez desde el admin y `comms` estampa el envío ([ADR-038](adr/ADR-038-comunicaciones-y-pwa-fase-6.md)) |
| `MediaAsset` | `visibility` (`PUBLIC`, `PRIVATE`), `objectKey` único, `originalFilename`, `contentType`, `byteSize`, `width?`, `height?`, `variants` JSON, `uploadedById?`, `status` (`PENDING`, `READY`, `FAILED`), `error?` | Sin bytes en la base; un solo bucket privado, la visibilidad decide la caché al servir; `variants` guarda las WebP de 480, 960 y 1600 px (`variants/<id>/w<ancho>.webp`) y la completa (`full`, en `variants/<id>/full.webp`), que se entrega en lugar del original ([ADR-114](adr/ADR-114-reglas-de-seguridad-privacidad-e-integridad.md) regla 8); `FAILED` cuando el objeto no es una imagen decodificable ([ADR-033](adr/ADR-033-contenido-y-medios-fase-1.md)) |
| `Document` | `title`, `kind` (`ESTATUTOS`, `REGLAMENTO`, `ACTA`, `OTRO`), `fileKey` único (`documents/<id>.pdf`), `originalFilename`, `byteSize`, `sha256?`, `contentSha256?`, `version`, `audience`, `status`, `uploadedById?` | El PDF es un objeto propio del bucket privado (no un `MediaAsset`); se abre por enlace a una URL prefirmada de 10 minutos ([ADR-034](adr/ADR-034-personas-y-mi-oe-fase-2.md)) |
| `DocumentArticle` | `documentId`, `articleKey`, `chapterKey`, `chapterTitle`, `unitType` (`ARTICLE`, `SECTION`), `number?`, `title`, `blocks` JSON, `body` derivado, `pages` JSON, `sortOrder`, `search` (`tsvector` generado en español) | Unique por (documento, clave); número obligatorio solo para artículos; bloques de texto, tabla o imagen privada y v1 compatible (ADR-042); la búsqueda usa `websearch_to_tsquery` y `ts_headline` sobre el índice GIN |

### comms

Definitivo desde la fase 6 ([ADR-038](adr/ADR-038-comunicaciones-y-pwa-fase-6.md)): `comms` importa `people`, `terms`, `content`, `participation` y `system`; nadie lo importa.

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `EmailTemplate` | `slug` único (`^[a-z0-9-]{2,60}$`), `name`, `subject`, `body` Markdown con `{nombre}`, `{apellido}`, `{correo}`, `{comités}`, `{semestre}`, `{url}`, `createdById?` | Se renderiza con el mismo Markdown del portal dentro del envoltorio de T-207 |
| `Campaign` | `name`, `templateId` (restrict), `segmentId` (restrict), `status` (`DRAFT`, `SCHEDULED`, `SENDING`, `SENT`, `CANCELLED`), `scheduledAt?`, `startedAt?`, `finishedAt?`, `totalCount`, `sentCount`, `failedCount`, `skippedCount`, `createdById?` | Solo se edita en `DRAFT`; al arrancar congela la audiencia en `CampaignRecipient`; el programado `campaigns` manda `campaigns.perMinute` correos por minuto por SES |
| `CampaignRecipient` | `campaignId`, `personId`, `status` (`PENDING`, `SENT`, `FAILED`, `SKIPPED`), `skipReason?` (`NO_EMAIL`, `OPTED_OUT`, `NO_CONSENT`, `CANCELLED`, `ANONYMIZED`), `messageId?`, `sentAt?`, `claimedAt?` | Única por (campaña, persona); `claimedAt` es el reclamo del lote que la va a enviar, que vence a los 15 minutos ([ADR-115](adr/ADR-115-reglas-de-campanas-y-tareas-de-gh.md) regla 1); elegibilidad: correo, `emailCampaigns` y, fuera del roster, consentimiento `COMMUNICATIONS`; el lote la vuelve a mirar antes de cada correo, menos `emailCampaigns`, y a quien se anonimizó lo omite con `ANONYMIZED` (ADR-115 regla 7) |
| `Message` | `personId`, `channel` (`EMAIL`, `PUSH`), `kind` (`TRANSACTIONAL`, `ANNOUNCEMENT`, `POINTS`, `REMINDER`, `SURVEY`, `CAMPAIGN`, `WORDLE`), `campaignId?`, `subject`, `status` (`SENT`, `FAILED`), `provider` (`console`, `resend`, `ses`, `webpush`), `providerId?`, `error?`, `dedupeKey?`, `sentAt?` | Registro de todo envío; una fila por persona y notificación; unique parcial `(personId, dedupeKey)` hace idempotente al bus |
| `PushSubscription` | `personId`, `endpoint` único, `p256dh`, `auth`, `userAgent?`, `createdAt`, `lastSeenAt` | Un dispositivo; se borra al responder 404 o 410, al quitarlo desde Ajustes, al salir de la OE o al anonimizarse |
| `NotificationPreference` | `personId` único, `emailCampaigns`, `pushAnnouncements`, `pushPoints`, `pushReminders`, `pushWordle` (todas `true`), `unsubscribeToken` único | Se crea perezosa; el token alimenta `/baja/[token]` y las cabeceras `List-Unsubscribe`; `pushWordle` gobierna solo el aviso diario del juego (ADR-074) |

### wallet

[ADR-040](adr/ADR-040-carnet-en-billeteras-fase-8.md): importa `identity`, `people` y `terms` por sus APIs; la app y los jobs son sus consumidores.

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `WalletPass` | `personId` (cascade), `platform` (`APPLE`, `GOOGLE`), `externalId`, `walletEpoch`, `tokenRevision`, `renderedTermId?`, `issuedAt?`, `lastIssuedAt?`, `lastRefreshedAt?`, `revokedAt?` | Unique por persona/plataforma. Google reserva antes de REST; emisión nula significa pendiente. Snapshots registran generación/revisión/término efectivamente publicados; Apple compara estos valores para el aviso persistente. La limpieza remota conserva la fila hasta éxito o 404 |

Google usa objeto `<issuerId>.<suffix>.<personId>` y Apple `personId` como serial. La baja invalida la generación local de inmediato; el outbox expira Google sin recrear pases y la anonimización reemplaza por un objeto mínimo sin datos personales. Fallos y ausencia de credenciales conservan el trabajo pendiente. La conciliación diaria recorre Google en lotes de 100. Dos locks separan el estado local corto del envío remoto, para que revocar nunca espere a Google.

### system

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `AuditLog` | `actorId?`, `action`, `entityType`, `entityId`, `before` JSON, `after` JSON, `ip?`, `legacy` | Misma transacción que la mutación |
| `AppConfig` | `key` único, `value`, `updatedById?` | `committees.min = 1`, `committees.max = 3`, `assemblies.requiredOrdinary = 1`, `permanence.assembliesForCredit = 3`, `score.shrinkK = 5`, `checkin.rotatingCodeDefault = false`, `permanence.threshold.active = 60`, `permanence.threshold.new = 80`, `permanence.threshold.probation = 80`, `permanence.threshold.transfer = 70`, `permanence.probationMargins = { active: 20, new: 0, probation: 0, transfer: 0 }` (ADR-060), `permanence.evaluationWindowDays = 14`, `permanence.warningDays = 21`, `requests.taskDays = 5`, versión de la política; sin siembra, `campaigns.transactionalReserve` (el margen del cupo diario para lo transaccional: sin fila, un tercio de `RESEND_DAILY_LIMIT`) y `campaigns.quotaCut` (el corte por cuota: `{ provider, reason, at, until }`; lo escribe el lote cuando el proveedor rechaza por cuota y un ADMIN al levantarlo) y `campaigns.quotaExhaustedAt` (la fecha sola que dejaban las versiones anteriores a ADR-116: solo se lee), [ADR-115](adr/ADR-115-reglas-de-campanas-y-tareas-de-gh.md) reglas 5 y 6 y [ADR-116](adr/ADR-116-reglas-de-correccion-privacidad-y-permisos.md) reglas 19 y 20 |
| `Outbox` | `eventType`, `payload` JSON, `dedupeKey?`, `takenDedupeKey?`, `attempts`, `nextAttemptAt`, `processedAt?`, `deadLetterAt?`, `lastError?` | Un pendiente por `dedupeKey`; mientras el poller tiene tomada la fila, su clave vive en `takenDedupeKey` (ADR-118 regla 3) |
| `ImportJob` | `type` (`ROSTER`, `GHPOINTS_ATTENDANCE`), `status` (`PREVIEW`, `APPLIED`, `DISCARDED`, `FAILED`), `filename`, `fileKey?` (`imports/AAAA/MM/<id>.<ext>`), `termId?`, `mapping` JSON, `payload` JSON (filas validadas y diff de la vista previa), `summary` JSON, `createdById?`, `appliedAt?` | Roster por término (formato en [13-importacion-del-roster.md](13-importacion-del-roster.md)) y migración; el archivo original queda en el bucket privado como objeto propio, no como `MediaAsset` |
| `LegacyAlias` | `path` único, `targetType` (`OCCASION`), `targetId` | `/asamblea/{publicId}` de GHPOINTS y los `publicId` retirados de sus historiales (`/a/…` y `/asamblea/…`); los `publicId` vigentes no necesitan alias porque `/a/{publicId}` es la misma URL |

### finance

Presupuesto del comité ([ADR-059](adr/ADR-059-presupuesto-del-comite.md) con las enmiendas de [ADR-060](adr/ADR-060-alineacion-con-la-normativa-2026.md) regla 12), migración `0024`. Importa `people` y `events` por esquema (claves foráneas) y `people` por API; nadie lo importa.

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `CommitteeBudget` | `committeeId`, `year`, `kind` (`ORDINARY`, `EXTRAORDINARY`), `title` (actividad del extraordinario), `status` (`DRAFT`, `OPEN`, `CLOSED`), `notes`, `submittedOn?`, `studentDevelopmentApprovedOn?`, `vpFinanceApprovedOn?`, `sanctionPercent`, `sanctionReason` | Ordinario anual (uno por comité y año, unique parcial) o extraordinario para una actividad no prevista (Regl. art. 51); se abre solo con las dos aprobaciones (check) y al menos un rubro; la sanción del 10 % por presentación tardía (Regl. art. 67) descuenta lo asignado con motivo; lo crea, aprueba, abre, cierra y sanciona ADMIN |
| `BudgetLine` | `budgetId`, `name`, `assigned` (`numeric(12,2)`), `sortOrder` | Rubro con su monto asignado; solo ADMIN lo edita; no se borra con movimientos |
| `EventApproval` | `committeeId`, `budgetId?`, `editionId?`, `title`, `description`, `eventOn`, `status` (`PENDING`, `APPROVED`, `REJECTED`), `requestedById?`, `decidedById?`, `decidedAt?`, `decisionNote` | Aval de evento (Regl. art. 36 par. 1; Est. art. 23.11 y 36.3): lo pide el comité y lo decide la Presidencia una sola vez; los gastos y traslados del evento se ligan al aval aprobado |
| `BudgetPrerequest` | `budgetId`, `month` (`AAAA-MM`), `submittedOn`, `submittedById?`, `notes` | Presolicitud mensual del Financiero (Est. art. 38.3 y par. 1): una por mes; sin ella no se registran gastos de ese mes |
| `BudgetExpense` | `budgetId`, `lineId`, `approvalId?`, `spentOn`, `amount`, `description`, `supplier`, `registeredById?` | Gasto contra un rubro de un presupuesto abierto; no supera el disponible; el proveedor es dato (Regl. art. 52); nunca se edita ni se borra |
| `BudgetTransfer` | `budgetId`, `fromLineId`, `toLineId`, `approvalId?`, `amount`, `reason`, `registeredById?` | Traslado de disponible entre rubros del mismo presupuesto, con motivo; con aval solo antes del evento (Est. art. 38 par. 2) |

### competition

The Games, la competencia por equipos de Días EAFIT ([ADR-089](adr/ADR-089-the-games-competencia-por-equipos.md)), su rúbrica, sus apuestas ([ADR-091](adr/ADR-091-apuestas-de-the-games.md)), sus capitanes ([ADR-095](adr/ADR-095-capitanes-de-the-games-desde-la-hoja-de-la-oe.md)) y sus poderes ([ADR-098](adr/ADR-098-poderes-de-the-games.md)); migraciones `0040` a `0043`, 19 tablas. Importa `events`, `forms` y `people` por esquema y por API; nadie lo importa salvo `src/app`. De los capitanes se guarda solo el nombre y el celular, que se borran al archivar la competencia; los puntos de aquí no son GH Points.

| Modelo | Campos clave | Notas |
| --- | --- | --- |
| `Competition` | `editionId`, `slug` (único), `name`, `status` (`DRAFT`, `LIVE`, `FINISHED`, `ARCHIVED`), `isRehearsal`, `firstDayOn?`, `secondDayOn?`, `registrationFormId?`, `bettingEnabled`, `startingCredits?`, `allowSelfBet`, `showCaptains`, `showStandings` | Una por edición (más la de ensayo); en `DRAFT` no sale en la vitrina; cerrada no admite cambios; `showCaptains` lo prende solo ADMIN y archivar lo apaga; `showStandings` arranca prendido y lo cambia la operación (ADR-107) |
| `CompetitionTeam` | `competitionId`, `number` (1 a 99, único), `name` (único sin mayúsculas), `color?`, `status` (`ACTIVE`, `WITHDRAWN`), `submissionId?`, `codeHash?`, `codeIssuedAt?`, `codeFailures`, `codeLockedUntil?`, `hubTermsVersion?`, `hubTermsAcceptedAt?` | El capitán no es usuario; el código del equipo se guarda solo como hash con secreto y se bloquea 15 minutos tras cinco fallos. `hubTermsVersion` y `hubTermsAcceptedAt` guardan la última versión de las instrucciones del hub que aceptó el equipo ([ADR-099](adr/ADR-099-instrucciones-del-hub-de-capitanes.md)) |
| `CompetitionTeamCaptain` | `teamId`, `position` (1 o 2, único por equipo), `name` (1 a 80), `phone?` (10 dígitos) | Solo nombre y celular, pegados de la hoja de la OE por ADMIN; el celular lo ve la operación y nunca la vitrina; archivar la competencia los borra |
| `CompetitionBase` | `competitionId`, `day` (1 o 2), `orderIndex`, `name`, `kind` (`NORMAL`, `MACRO`), `location?` | Las de inflables son `MACRO` (2000/1000/0) |
| `CompetitionStaff` | `competitionId`, `personId`, `role` (`OPERATOR`, `JUDGE`), `baseId?` | El juez va ligado a una base (check) y es el líder de esa base; se incluye en Mis datos. Es la única tabla de la que sale el acceso a una competencia |
| `CompetitionExtraJuryScore` | `extraId`, `teamId`, `judge` (1 a 60), `scores` (5 notas del 1 al 10) | Las notas de un jurado en una extra de puntos directos, como The Challenge; únicas por extra, jurado y equipo. No tocan el libro: ordenan a los equipos para que la Dirección ponga el podio ([ADR-103](adr/ADR-103-calificacion-de-the-challenge-por-jurados.md)) |
| `CompetitionSupport` | `competitionId`, `baseId`, `personId`, `role` (`GRADER`, `OVERSEER`, `VAR`) | El apoyo de una base: calificador, veedores y VAR, cargados desde la hoja del GAP; pueden ser miembros activos, honorarios o en licencia ([ADR-102](adr/ADR-102-apoyo-de-la-base-en-licencia.md)). Una persona por base (único). No da ningún acceso; se incluye en Mis datos ([ADR-101](adr/ADR-101-personal-de-the-games-desde-la-hoja-del-gap.md)) |
| `CompetitionRotation` | `competitionId`, `day`, `number`, `status` (`PENDING`, `ACTIVE`, `CLOSED`), `plannedSeconds`, `startsAt?`, `endsAt?`, `closedAt?` | Una sola `ACTIVE` por competencia (unique parcial); cerrar no completa enfrentamientos |
| `CompetitionMatchup` | `rotationId`, `baseId`, `teamAId`, `teamBId`, `source` (`GENERATED`, `MANUAL`), `startedAt?`, `startedById?` | Únicos por rotación y base y por rotación y equipo; A ≠ B. `startedAt` lo marca el líder al confirmar los poderes o el registro del resultado, y cierra la declaración de poderes; la base empieza con la rotación ([ADR-106](adr/ADR-106-la-base-empieza-con-la-rotacion.md)) |
| `CompetitionResult` | `matchupId`, `outcome` (`A_WIN`, `B_WIN`, `DRAW`), `notes`, `recordedById?`, `supersededAt?`, `supersedeReason?`, `officialOutcome?`, `powerDetail?` | Uno vigente por enfrentamiento (unique parcial); corregir lo reemplaza. `outcome` es el de la cancha; con poderes, `officialOutcome` y `powerDetail` guardan el oficial y su desglose (check: los dos o ninguno) |
| `CompetitionPowerGrant` | `competitionId`, `teamId`, `power` (`RESULT_SWAP`, `DOUBLE_POINTS`, `CANCEL_POWER`, `LATE_START`, `ONE_PLAYER_DOWN`), `day`, `status` (`ASSIGNED`, `DELIVERED`, `VOIDED`), `deliveredAt?`, `deliveredById?`, `voidedAt?`, `voidedById?`, `voidReason?` | Una tarjeta física de poder; máximo 5 activas por equipo y 3 por jornada; solo una entregada se puede usar; anular exige motivo |
| `CompetitionPowerUse` | `competitionId`, `grantId`, `rotationId`, `teamId`, `baseId`, `status` (`ACTIVE`, `REVERTED`), `receivedById?`, `createdAt`, `revertedAt?`, `revertedById?`, `revertReason?` | La declaración de una tarjeta en una rotación; un uso activo por tarjeta y uno por equipo y rotación (uniques parciales); revertir exige motivo |
| `CompetitionExtra` | `competitionId`, `name`, `day`, `rubricScale?` | Competencia extra, como la de talentos; fijar el total inserta la diferencia. Con `rubricScale`, los puntos salen de la rúbrica: total llevado a 100 × escala |
| `CompetitionExtraCriterion` | `extraId`, `name`, `weight` (1 a 100), `orderIndex` | Criterio de la rúbrica; The Challenge: 20/20/20/15/10 |
| `CompetitionExtraScore` | `criterionId`, `teamId`, `score` (1 a 10), `recordedById?` | Nota consolidada de un equipo en un criterio (única por criterio y equipo) |
| `CompetitionPointEntry` | `competitionId`, `teamId`, `day`, `kind` (`MATCH`, `EXTRA`, `ADJUSTMENT`, `REVERSAL`), `points`, `reason`, `resultId?`, `extraId?`, `reversalOfId?` | Libro append-only; las posiciones se suman de aquí y nunca se guardan |
| `CompetitionAnnouncement` | `competitionId`, `message` (1 a 280), `level` (`INFO`, `WARNING`, `URGENT`), `active` | Lo publica la vitrina |
| `CompetitionMarket` / `CompetitionMarketOption` | `competitionId`, `title`, `status` (`DRAFT`, `OPEN`, `CLOSED`, `RESOLVED`, `CANCELLED`), `matchupId?`, `closesAt?`, `winnerTeamId?`, `resolvedAt?`; opciones por equipo | La apuesta abierta cuyo `closesAt` pasó se lee cerrada |
| `CompetitionBet` | `marketId`, `teamId`, `pickTeamId`, `stake` | Una por equipo y apuesta (unique) |
| `CompetitionCreditEntry` | `competitionId`, `teamId`, `kind` (`GRANT`, `STAKE`, `PAYOUT`, `REFUND`, `ADJUSTMENT`, `REVERSAL`), `amount`, `betId?`, `reversalOfId?` | Libro de puntos de apuestas; único por (apuesta, tipo): resolver dos veces no paga dos veces |

## Restricciones que no negocia el esquema

Uniques parciales declarados en el esquema de cada módulo (`uniqueIndex().on().where(sql)`), de modo que salen en la migración SQL y `db:release` verifica que existan:

| Índice | Regla |
| --- | --- |
| `PointEntry(checkInId) WHERE kind = 'CHECKIN'` | Una entrada de crédito por check-in |
| `PointEntry(reversalOfId)` único | Una reversión por entrada |
| `PointEntry(wordleGameId)` único | Una acreditación de Wordle por partida; solo WORDLE lleva este vínculo |
| `PointEntry(rewardId, kind) WHERE rewardId IS NOT NULL` único | Un premio base (CHALLENGE) y un extra (BOOST) por `Reward` (el literal nuevo del enum no se puede usar en la transacción del `ADD VALUE` y el cast a text no es IMMUTABLE); los checks con `kind::text` limitan 1 a 20 puntos y exigen `rewardId` solo en esos tipos ([ADR-067](adr/ADR-067-retos-boosters-y-coleccion.md)) |
| `ChallengeParticipation(challengeId, personId)` y `(challengeId, requestId)` únicos | Una participación por reto y persona; reintentos idempotentes |
| `ChallengeQuestion(challengeId, ordinal)` único; check `ordinal` 1 a 5 y 2 a 6 opciones | Preguntas ordenadas y acotadas |
| `ChallengeEvidenceFile(objectKey)` y `(participationId, ordinal)` únicos; check `ordinal` 1 a 3 | Hasta tres imágenes por entrega, una fila por objeto |
| `Reward(participationId)` y `Reward(checkInId)` únicos; check exactamente una fuente; checks de rangos (base 0 a 20, porcentajes permitidos) | Un premio por participación o por asistencia impulsada |
| `BoosterItem(sourceAchievementId)` único; `BoosterItem(personId, targetChallengeId)` y `(personId, targetOccasionId)` únicos `WHERE status <> 'REVOKED'` | Un booster por logro; un booster por persona y participación |
| `BoostCampaign`: check `(challengeId IS NULL) <> (occasionId IS NULL)` y `percent IN (25, 50, 100)` | Un objetivo por campaña |
| `BadgeDefinition(code)` único; `(family, level) WHERE family <> 'SPECIAL'` único | Un catálogo sin niveles repetidos |
| `Achievement(personId, badgeId) WHERE revokedAt IS NULL` y `(personId, featuredPosition)` únicos | Un logro vivo por insignia; hasta tres destacadas sin repetir posición |
| `Challenge`: checks `kind = 'TRIVIA' ⇔ passPercent IS NOT NULL`, `kind = 'PRESENTIAL' ⇔ occasionId IS NOT NULL`, `audience = 'COMMITTEES' ⇒ comités no vacíos`, `opensAt < closesAt`, `basePoints` 0 a 20 | Formato y público coherentes |
| `WordleGame(personId, day)` y `WordleGame(answer, day)` únicos | Una partida por integrante y respuestas distintas cada día |
| `WordleAttempt(gameId, ordinal)` y `WordleAttempt(gameId, requestId)` únicos | Un intento por ordinal y reintentos de red idempotentes |
| `Game2048Run(personId, day) WHERE creditedAt IS NOT NULL` único | Un solo crédito por persona y día, aunque dos pestañas cierren a la vez |
| `Game2048Run(personId) WHERE status = 'IN_PROGRESS'` único | Una sola partida abierta por persona: pedir otra devuelve la que está a medias |
| `Game2048Run(personId, startRequestId)` y `(personId, finishRequestId)` únicos | Reintentos de red idempotentes al empezar y al cerrar |
| `SudokuRun(personId, day) WHERE creditedAt IS NOT NULL`, `(personId) WHERE status = 'IN_PROGRESS'`, `(personId, startRequestId)` y `(personId, finishRequestId)` únicos | Los mismos cuatro del 2048: un crédito por persona y día, una sola partida abierta y reintentos idempotentes |
| `PointEntry(game2048RunId)` único | Una acreditación de 2048 por partida; los checks con `kind::text` limitan 1 a 6 puntos y exigen el vínculo solo en ese tipo |
| `Game2048Run`: checks `moves ~ '^[UDLR]+$' and length(moves) <= 4000`, `moveCount = length(moves)`, crédito solo en `FINISHED` y entre 1 y 6 | La evidencia y su contador no pueden separarse; PostgreSQL limita el contador de repetición de una regex a 255, así que el largo va con `length()` |
| `SudokuRun`: checks `givens ~ '^[0-9]{81}$'`, `solution ~ '^[1-9]{81}$'`, `finishRequestId` solo en `SOLVED`, crédito solo en `SOLVED` y entre 1 y 6, y `not assisted or creditedPoints <= 3` | El modo con ayudas nunca paga más de la mitad aunque el comando se equivoque; que las dadas coincidan con la solución lo cubren las pruebas, porque un check pediría una función |
| `Membership(personId)` único | Una membresía por persona |
| `CarnetToken(personId)` y `CarnetToken(token)` únicos | Un token de billetera por persona, sin colisiones |
| `WalletPass(personId, platform)` único | Una reserva o pase por persona y plataforma |
| `Permission(personId, code) WHERE committeeId IS NULL` y `(personId, code, committeeId) WHERE committeeId IS NOT NULL` | Sin permisos duplicados |
| `CommitteeMembership(personId, committeeId, termId)` único | Una pertenencia por término |
| `CommitteeRoleAssignment(committeeId, termId, roleCode) WHERE coDirector = false AND endedAt IS NULL` | Un titular por cargo, comité y término |
| `CommitteeRoleAssignment(committeeId, termId, roleCode) WHERE coDirector = true AND endedAt IS NULL` | Una codirección por cargo, comité y término |
| `CommitteeRoleAssignment(membershipId, roleCode) WHERE endedAt IS NULL` | Sin cargo repetido en la misma pertenencia |
| `CheckIn(occasionId, personId)` único | Un check-in por persona y ocasión |
| `Outbox(dedupeKey) WHERE processedAt IS NULL AND deadLetterAt IS NULL` | Un pendiente por clave |
| `LegacyAlias(path)` único | Un destino por ruta antigua |
| `Occasion(termId) WHERE assemblyKind = 'BOARD_ELECTION' AND status <> 'CANCELLED'` | Una elección de junta no cancelada por término; las vueltas adicionales `RUNOFF` no tienen límite de cantidad ([ADR-147](adr/ADR-147-vueltas-adicionales-de-eleccion-obligatorias.md)) |
| `Occasion(publicId)` único | Una URL de check-in por ocasión |
| `CommitteeParticipation(occasionId, committeeId)` único | Un score por comité y ocasión |
| `TermStanding(termId)` único | Un cierre por término |
| `AssemblyRequirement(termId, personId)` único | Un ajuste por persona y término |
| `CommitteeRepresentative(committeeId, termId, role)` y `(committeeId, termId, personId)` únicos; `CommitteeAssemblyAttendance(occasionId, committeeId)` único | Un titular y un suplente por comité y término, una persona por comité; una fila por comité y asamblea |
| `Occasion(legacyId)`, `CheckIn(legacyId)` y `PointEntry(legacyId)` únicos `WHERE legacyId IS NOT NULL` | Una fila por registro migrado de participación |
| `Page(slug)`, `Event(slug)` únicos; `EventEdition(eventId, slug)` único | Una URL por página, evento y edición |
| `MediaAsset(objectKey)` único | Un registro por objeto del bucket |
| `EditionCommittee(editionId, committeeId)` único | Un comité organiza una edición una sola vez |
| `Card`: check `(personId IS NULL) <> (organizationId IS NULL)`; `Card(submissionId)` único `WHERE submissionId IS NOT NULL` | Un solo sujeto por tarjeta; una tarjeta por respuesta |
| `Consent(personId, purpose) WHERE revokedAt IS NULL` | Un consentimiento vivo por persona y propósito |
| `Person(legacyId)` y `Committee(legacyId)` únicos `WHERE legacyId IS NOT NULL` | Una fila por registro migrado de GHPOINTS |
| `MembershipTerm(personId, termId) WHERE committeeId IS NULL` y `(personId, termId, committeeId) WHERE committeeId IS NOT NULL` | Una condición por persona y término, y una por comité |
| `Interaction(refType, refId) WHERE refId IS NOT NULL` | Una interacción automática por evento del outbox |
| `Tag(lower(name))` único; `PersonTag(personId, tagId)` único | Sin etiquetas repetidas |
| `OnboardingProgress(personId, termId, stepKey)` único | Un avance por paso |
| `Document(fileKey)` único; `DocumentArticle(documentId, articleKey)` único | Un registro por PDF y un artículo por clave |
| `PermanenceRule(termId, key) WHERE scope = 'GENERAL'` y `(termId, committeeId, key) WHERE scope = 'COMMITTEE'` | Una clave por tabla |
| `PermanenceTable(termId) WHERE scope = 'GENERAL'` y `(termId, committeeId) WHERE scope = 'COMMITTEE'` | Un bloqueo y comentario por tabla |
| `WorkGroup(termId, code) WHERE code IS NOT NULL` | Un comité de trabajo por código y término |
| `WorkGroupEvaluator(groupId, personId)` y `WorkGroupMembership(groupId, personId)` únicos | Sin evaluadores ni miembros repetidos |
| `LeaderScore(ruleId, personId)` y `ManualCredit(ruleId, personId)` únicos | Un puntaje y un crédito por criterio y persona |
| `PermanenceSnapshot(termId, personId)` único | Un snapshot por persona y término |
| `PermanenceDecision(termId, personId, committeeId) WHERE committeeId IS NOT NULL` y `(termId, personId) WHERE committeeId IS NULL` | Una decisión por comité y una por persona |
| `Recognition(termId, committeeId, month) WHERE kind = 'MEMBER_OF_MONTH'` | Un destacado por comité y mes |
| `Form(slug)` único | Una URL por formulario |
| `EditionRegistration(editionId, personId)` único | Una inscripción por persona y edición |
| `Organization(lower(name))` único; `OrganizationContact(organizationId, personId)` único; `OrganizationContact(organizationId) WHERE isPrimary`; `OrganizationTag(organizationId, tagId)` único | Sin organizaciones ni contactos repetidos; un contacto principal |
| `PipelineStage`: check `NOT (isWon AND isLost)` | Una etapa no es ganada y perdida a la vez |
| `Interaction`: check `personId IS NOT NULL OR organizationId IS NOT NULL` | Toda interacción tiene sujeto |
| `Request(personId, kind) WHERE status = 'PENDING' AND kind <> 'EXCUSE'` y `(personId, occasionId) WHERE status = 'PENDING' AND kind = 'EXCUSE'`; check `status <> 'REJECTED' OR reason IS NOT NULL` y `kind <> 'EXCUSE' OR occasionId IS NOT NULL` | Una solicitud pendiente por tipo y una excusa pendiente por ocasión; rechazar exige motivo |
| `InternalCall`: check `closesAt > opensAt`; `InternalCallEntry(callId, personId)` único | Ventana válida; una inscripción por persona y convocatoria |

Reglas que viven en el dominio y se prueban en integración: tope de 3 comités por término para activos, topes diario y semanal de puntos extra con advisory lock por persona y reserva al enviar, booster consumido solo si aporta puntos, cierre de puntos que exige resolver participaciones, reservas y pronósticos en juego, `APPROVED ⇔ una entrada CHECKIN viva`, término derivado de la fecha, ledger cerrado tras `pointsClosedAt`, transiciones de etapa y de ocasión, `params` válidos por tipo de cálculo, nota obligatoria en evaluaciones insuficientes y puntajes por debajo del peso, motivo obligatorio al cambiar una propuesta, permanencia cerrada tras `permanenceClosedAt`, una respuesta por correo y formulario salvo `allowMultiple`, tope y ventana del formulario, cupo de la convocatoria con `FOR UPDATE`, alta solo de estudiantes con correo institucional y sin membresía.

## Excepción del primer acceso (ADR-039)

El bootstrap privado crea una persona real `STUDENT/MEMBER` con `source=BOOTSTRAP`, membresía `ACTIVE` con término de ingreso real y permiso global `ADMIN`. No crea pertenencias a comités, consentimiento ni importación; queda auditado en una transacción y limitado al primer ADMIN. El roster normal completa posteriormente la ficha y los comités después de publicar la política y activar su versión.

## Enmienda de verificación normativa · ADR-061

Las migraciones 0026–0027 agregan `membership.leaveCondition` (condiciones por comité y general conservadas al salir a licencia), `membership_term.resumedNew` y `resumedTransfer` (condición retomada al regreso sin alterar `firstTermId`). El cambio de estado consume la copia dentro de la misma transacción; conserva las decisiones explícitas del término de regreso. Ver [ADR-061](adr/ADR-061-verificacion-y-correcciones-de-normativa-2026.md).

## Constancias y continuidad de macroeventos (ADR-157)

`appointment_election_record` conserva origen, acta, requisitos revisados, composición de la candidatura al revisar y responsable. Un cambio en los nombramientos de ese cargo invalida su uso en el conteo hasta nueva revisión.

`macroevent_review` guarda un corte por evento y año, fecha de segunda asamblea, acta, cargos electos contados y resultado institucional. `macroevent_reactivation` conserva propuestas con misión, plan y mesa completa, su presentación en jornadas electorales, decisión de Junta y aviso a Asamblea. Son registros administrativos privados; no publican datos de las candidaturas.

## Inventario y carnet universitario (ADR-150)

`Person.cardUid` es nullable durante la transición, único cuando existe y canónico en cuatro pares hexadecimales mayúsculos separados por espacios. Ajustes lo exige al guardar el perfil de miembro; no forma parte de los DTO de directorio/calendario ni sustituye EPIK o los tokens del carnet OE.

`inventory` conserva materiales `UNIT` o `QUANTITY`, unidades con etiqueta y estado, ubicación/caja y existencias en cuarentena. La concesión referencia el identificador exacto del cargo logístico sin FK hacia un nombramiento que el dominio puede retirar. La reserva conserva un solo comité/edición, reservante y recogedor, intervalo y líneas; las unidades asignadas mantienen devolución/pérdida individual. Los movimientos conservan clave idempotente y huella del contenido. Las incidencias guardan nota, gestión, estado y remisión. Sus notas no se copian al outbox ni a la auditoría.

Una devolución parcial reduce solamente lo pendiente; daño y pérdida no producen existencias prestables. La anonimización redacta nombres conservados y notas asociadas sin alterar el saldo físico. Mis datos incluye proyecciones propias con límites declarados y remite notas y gestión a revisión por el canal de la política.
