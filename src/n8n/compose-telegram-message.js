// Edition-specific entry point; shared runtime is included by the builder.
const EDITION = 'US';
return MP_COMPOSE(EDITION, {$input, $getWorkflowStaticData, Date, console});
