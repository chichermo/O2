'use strict';

function rowToIncident(row) {
  return {
    id: row.id,
    opgeslagenOp: row.opgeslagen_op,
    datumIncident: row.datum_incident || '',
    verbaleAgressie: !!row.verbale_agressie,
    fysiekeAgressie: !!row.fysieke_agressie,
    beschrijving: row.beschrijving || '',
    leerlingen: Array.isArray(row.leerlingen) ? row.leerlingen : [],
    personeel: Array.isArray(row.personeel) ? row.personeel : [],
    opvolgingen: Array.isArray(row.opvolgingen) ? row.opvolgingen : [],
    andereData: row.andere_data || '',
    beschrijvingBijlagen: Array.isArray(row.beschrijving_bijlagen)
      ? row.beschrijving_bijlagen
      : Array.isArray(row.beschrijvingBijlagen)
        ? row.beschrijvingBijlagen
        : [],
  };
}

function incidentToRow(incident) {
  return {
    id: incident.id,
    datum_incident: incident.datumIncident || null,
    verbale_agressie: !!incident.verbaleAgressie,
    fysieke_agressie: !!incident.fysiekeAgressie,
    beschrijving: incident.beschrijving || '',
    leerlingen: incident.leerlingen || [],
    personeel: incident.personeel || [],
    opvolgingen: incident.opvolgingen || [],
    andere_data: incident.andereData || '',
    beschrijving_bijlagen: incident.beschrijvingBijlagen || [],
    opgeslagen_op: incident.opgeslagenOp || new Date().toISOString(),
  };
}

/** Prefer API file URLs so attachments still open after public storage policies go away. */
function rewriteAttachmentUrl(file) {
  if (!file || typeof file !== 'object') return file;
  const path = file.storagePath || file.storage_path || '';
  if (!path) return file;
  return {
    ...file,
    storagePath: path,
    url: `/api/attachments/file?path=${encodeURIComponent(path)}`,
  };
}

function rewriteIncidentAttachments(incident) {
  if (!incident) return incident;
  const beschrijvingBijlagen = (incident.beschrijvingBijlagen || []).map(rewriteAttachmentUrl);
  const opvolgingen = (incident.opvolgingen || []).map((opv) => ({
    ...opv,
    bijlagen: (opv.bijlagen || []).map(rewriteAttachmentUrl),
  }));
  return { ...incident, beschrijvingBijlagen, opvolgingen };
}

module.exports = {
  rowToIncident,
  incidentToRow,
  rewriteIncidentAttachments,
  rewriteAttachmentUrl,
};
