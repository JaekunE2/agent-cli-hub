'use strict';
// The preview renderer still ships even though Settings no longer hosts a gallery.
const live='toggle button secondary checkbox segmented agent-status select progress dropzone stepper dial rating star-rating';
const standard='composer input radio slider tabs command copy pull-refresh swipe-deck accordion dialog popover toast notify-stack tooltip sortable hold-button otp';
const effects=[
  'blast blastInk blastCloud groundSlamSmoke smokePlume smokeRingWisp puff brakeDust mechaExhaust dialBackfire',
  'burst inkBurst impactFlash impactRays shards yutaponCubes pebble starNova ignitionFlare animeBolt kutsunaBolt',
  'auraSwirl beamJet kira ring donut liquidBurst splash splashCrown windRibbon windSpear capeVortex afterimageDash',
  'afterimageRoll smearTrail itanoContrail zipTail dialogZipDismiss wob scrollUnfurl scrollRollShut slash slashWrap',
  'seamSlash zSlash dryBrushFangs lines ticks focusLines suctionLines sfx',
].join(' ').split(' ').map(name=>'fx-'+name);
module.exports={live:live.split(' '),standard:standard.split(' '),effects};
