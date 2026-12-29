// ---- Équipements et éléments d'un bien (poêle, PAC, fosse, toiture...) ----
// Un équipement est rangé dans property.equipments ; une intervention pointe
// vers lui par entry.equipmentId.
var EQUIPMENT_TEMPLATES = [
  { kind: 'poele', icon: '🔥', label: 'Poêle à bois', typeIds: ['ramonage'] },
  { kind: 'pac', icon: '❄️', label: 'PAC / clim', typeIds: ['entretien-pac'] },
  { kind: 'chaudiere', icon: '♨️', label: 'Chaudière', typeIds: ['entretien-chaudiere'] },
  { kind: 'fosse', icon: '💧', label: 'Fosse septique', typeIds: ['vidange-fosse'] },
  { kind: 'toiture', icon: '🏠', label: 'Toiture', typeIds: ['nettoyage-toiture'] },
  { kind: 'gouttieres', icon: '🌧️', label: 'Gouttières', typeIds: ['entretien-gouttieres'] },
  { kind: 'facades', icon: '🧱', label: 'Façades', typeIds: ['nettoyage-facades'] },
  { kind: 'autre', icon: '🔧', label: 'Autre', typeIds: [] }
];

function getEquipments(propertyId){
  var v = state.properties[propertyId];
  return (v && v.equipments) || [];
}

function getEquipment(propertyId, id){
  return getEquipments(propertyId).filter(function(q){ return q.id === id; })[0] || null;
}

function equipmentTemplate(kind){
  return EQUIPMENT_TEMPLATES.filter(function(t){ return t.kind === kind; })[0] ||
    EQUIPMENT_TEMPLATES[EQUIPMENT_TEMPLATES.length - 1];
}

function equipmentsForType(propertyId, typeId){
  return getEquipments(propertyId).filter(function(q){ return (q.typeIds || []).indexOf(typeId) > -1; });
}

// Équipement d'une intervention : celui choisi, sinon le seul qui suit ce type.
function entryEquipmentId(propertyId, entry){
  // 'aucun' : équipement supprimé, ne pas basculer sur un autre. Un identifiant
  // inconnu (équipement jamais enregistré) repasse en rattachement automatique.
  if(entry.equipmentId === 'aucun') return null;
  if(entry.equipmentId && getEquipment(propertyId, entry.equipmentId)) return entry.equipmentId;
  var candidates = equipmentsForType(propertyId, entry.typeId);
  return candidates.length === 1 ? candidates[0].id : null;
}

function getEquipmentEntries(propertyId, equipmentId){
  return (state.entries[propertyId] || []).filter(function(e){
    return entryEquipmentId(propertyId, e) === equipmentId;
  }).sort(function(a, b){
    if(a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (b.createdAt || '') < (a.createdAt || '') ? -1 : 1;
  });
}

// Fige les rattachements évidents. Appelé avant ET après toute modification de
// la liste : ajouter un 2e poêle ne doit pas détacher l'historique du 1er.
function attachObviousEntries(propertyId){
  (state.entries[propertyId] || []).forEach(function(e){
    var id = entryEquipmentId(propertyId, e);
    if(id) e.equipmentId = id;
  });
}

// Toutes les échéances d'un bien : une par (équipement, type), puis les types
// activés qu'aucun équipement ne couvre.
function listDeadlines(propertyId){
  var v = state.properties[propertyId];
  if(!v) return [];
  var out = [];
  getEquipments(propertyId).forEach(function(q){
    (q.typeIds || []).forEach(function(typeId){
      var st = computeStatus(propertyId, typeId, q.id);
      if(st) out.push(st);
    });
  });
  (v.enabledTypes || []).forEach(function(typeId){
    if(equipmentsForType(propertyId, typeId).length) return;
    var st = computeStatus(propertyId, typeId);
    if(st) out.push(st);
  });
  return out;
}

function deadlineText(st){
  if(!st.last) return 'Aucun historique';
  if(!st.cfg.months) return 'Dernière intervention : ' + fmtDate(st.last.date);
  return (st.isOverdue ? 'Dépassée depuis le ' : 'Prochaine : le ') + fmtDate(st.nextDueIso);
}

function deadlineColor(st){
  if(st.isOverdue) return 'var(--red)';
  if(st.isWarning) return 'var(--yellow)';
  return (st.last && st.cfg.months) ? 'var(--green)' : 'var(--text-muted)';
}

function renderEquipmentsSection(propertyId){
  var list = getEquipments(propertyId);
  var html = '<section><h2 class="section-title"><span>Équipements' + (list.length ? ' (' + list.length + ')' : '') + '</span>';
  if(canEditProperty(propertyId)) html += '<span class="export-actions"><button class="export-btn" id="addEquipmentBtn">+ Ajouter</button></span>';
  html += '</h2>';
  if(!list.length){
    return html + '<div class="gauge-empty">Ajoute un équipement (poêle, PAC, fosse septique...) pour suivre son historique.</div></section>';
  }
  html += '<div class="dash-grid">';
  list.forEach(function(q){
    var statuses = (q.typeIds || []).map(function(t){ return computeStatus(propertyId, t, q.id); }).filter(Boolean);
    var next = mostUrgent(statuses);
    var count = getEquipmentEntries(propertyId, q.id).length;
    html += '<div class="dash-card equipment-card" data-equipment-id="' + q.id + '" role="button" tabindex="0">' +
      '<div class="dash-card-name">' + equipmentTemplate(q.kind).icon + ' ' + escapeHtml(q.name) + '</div>' +
      '<div class="dash-card-meta">' + count + ' intervention' + (count > 1 ? 's' : '') + '</div>' +
      (next ? '<div style="font-size:12px; color:' + deadlineColor(next) + ';">' + escapeHtml(next.typeLabel + ' · ' + deadlineText(next)) + '</div>' : '') +
      '</div>';
  });
  return html + '</div></section>';
}

function bindEquipmentsSection(content){
  var add = document.getElementById('addEquipmentBtn');
  if(add) add.onclick = function(){ openEquipmentForm(activePropertyId, null); };
  Array.prototype.forEach.call(content.querySelectorAll('.equipment-card'), function(card){
    card.onclick = function(){ openEquipmentModal(activePropertyId, card.getAttribute('data-equipment-id')); };
    card.onkeydown = function(e){ if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); card.onclick(); } };
  });
}

// Plus urgent d'abord : échéance la plus proche, sinon le premier sans date.
function mostUrgent(statuses){
  return statuses.slice().sort(function(a, b){
    var da = a.remainingDays !== null ? a.remainingDays : Infinity;
    var db = b.remainingDays !== null ? b.remainingDays : Infinity;
    return da === db ? 0 : (da < db ? -1 : 1);
  })[0] || null;
}

// ---- Fiche d'un équipement : infos, échéances, historique ----
function openEquipmentModal(propertyId, equipmentId){
  var q = getEquipment(propertyId, equipmentId);
  if(!q) return;
  var entries = getEquipmentEntries(propertyId, equipmentId);
  var stats = computeCostStats(entries);

  var infos = [['Marque / modèle', q.model], ['Installé le', q.installDate && fmtDate(q.installDate)],
    ['Fin de garantie', q.warrantyEnd && fmtDate(q.warrantyEnd)], ['Prestataire', q.provider], ['Notes', q.notes]]
    .filter(function(r){ return r[1]; })
    .map(function(r){ return '<div class="property-fiche">' + r[0] + ' : ' + escapeHtml(r[1]) + '</div>'; }).join('');

  var deadlines = (q.typeIds || []).map(function(t){ return computeStatus(propertyId, t, q.id); }).filter(Boolean)
    .map(function(st){
      return '<div class="gauge-card"><div class="gauge-top"><span class="gauge-label">' + escapeHtml(st.typeLabel) + '</span>' +
        '<span class="gauge-status" style="color:' + deadlineColor(st) + ';">' + escapeHtml(deadlineText(st)) + '</span></div></div>';
    }).join('');

  var rows = entries.map(function(e){
    var t = state.types.filter(function(x){ return x.id === e.typeId; })[0];
    return '<div class="history-row" data-entry-id="' + e.id + '"><div class="history-main">' +
      '<div class="history-type">' + escapeHtml(t ? t.label : e.typeId) + '</div>' +
      (e.notes ? '<div class="history-notes">' + escapeHtml(e.notes) + '</div>' : '') +
      (e.provider ? '<div class="history-notes">🔧 ' + escapeHtml(e.provider) + '</div>' : '') +
      '</div><div class="history-meta">' + (e.cost != null ? '<div class="km">' + fmtEuro(e.cost) + '</div>' : '') +
      '<div>' + fmtDate(e.date) + '</div></div></div>';
  }).join('');

  document.getElementById('modal').innerHTML =
    '<h3>' + equipmentTemplate(q.kind).icon + ' ' + escapeHtml(q.name) + ' <button class="icon-btn" id="closeModalBtn" aria-label="Fermer">\u2715</button></h3>' +
    infos +
    '<hr class="hr">' + (deadlines || '<div class="gauge-empty">Aucun type d\'entretien associé.</div>') +
    '<h3 class="section-subtitle" style="margin-top:16px;">Historique (' + entries.length + ')' + (stats.hasAny ? ' · ' + fmtEuro(stats.total) : '') + '</h3>' +
    (rows || '<div class="empty-state">Aucune intervention pour cet équipement.</div>') +
    '<div class="modal-actions" style="margin-top:16px;">' +
      (canEditProperty(propertyId) ? '<button class="btn btn-ghost" id="editEquipmentBtn">Modifier</button>' : '') +
      (canContribute(propertyId) ? '<button class="btn btn-primary" id="equipmentEntryBtn">+ Intervention</button>' : '') +
    '</div>';

  document.getElementById('modalOverlay').classList.add('open');
  document.getElementById('closeModalBtn').onclick = closeModal;
  var edit = document.getElementById('editEquipmentBtn');
  if(edit) edit.onclick = function(){ openEquipmentForm(propertyId, equipmentId); };
  var addEntry = document.getElementById('equipmentEntryBtn');
  if(addEntry) addEntry.onclick = function(){ openEntryModal(null, equipmentId); };
  if(canEditProperty(propertyId)){
    Array.prototype.forEach.call(document.querySelectorAll('#modal .history-row'), function(row){
      row.onclick = function(){ openEntryModal(row.getAttribute('data-entry-id')); };
    });
  }
}

// ---- Création / modification d'un équipement ----
function openEquipmentForm(propertyId, equipmentId){
  var v = state.properties[propertyId];
  if(!v || !canEditProperty(propertyId)) return;
  var q = equipmentId ? getEquipment(propertyId, equipmentId) : null;
  var first = EQUIPMENT_TEMPLATES[0];
  var selected = q ? (q.typeIds || []) : first.typeIds;

  function monthsFor(typeId){
    var iv = q && q.intervals && q.intervals[typeId];
    if(iv && iv.months !== undefined) return iv.months;
    var cfg = getTypeConfig(v, typeId);
    return cfg ? cfg.months : null;
  }
  var typeRows = state.types.slice().sort(function(a, b){ return a.label.localeCompare(b.label, 'fr'); }).map(function(t){
    var months = monthsFor(t.id);
    return '<div class="type-row"><div class="type-row-main">' +
      '<input type="checkbox" class="eq-type" value="' + t.id + '"' + (selected.indexOf(t.id) > -1 ? ' checked' : '') + '>' +
      '<span class="name">' + escapeHtml(t.label) + '</span>' +
      '<input type="number" min="1" class="eq-months" data-type="' + t.id + '" value="' + (months == null ? '' : months) + '" placeholder="—"><span class="unit">mois</span>' +
      '</div></div>';
  }).join('');

  function field(id, label, value, type){
    return '<div class="field"><label>' + label + '</label><input type="' + (type || 'text') + '" id="' + id + '" value="' + escapeHtml(value || '') + '"></div>';
  }

  document.getElementById('modal').innerHTML =
    '<h3>' + (q ? 'Modifier l\'équipement' : 'Nouvel équipement') + ' <button class="icon-btn" id="closeModalBtn" aria-label="Fermer">\u2715</button></h3>' +
    '<div class="field"><label>Modèle</label><select id="eq-kind">' + EQUIPMENT_TEMPLATES.map(function(t){
      return '<option value="' + t.kind + '"' + (q && q.kind === t.kind ? ' selected' : '') + '>' + t.icon + ' ' + t.label + '</option>';
    }).join('') + '</select></div>' +
    field('eq-name', 'Nom', q ? q.name : first.label) +
    '<div class="field"><label>Entretiens suivis et périodicité</label>' + typeRows + '</div>' +
    field('eq-model', 'Marque / modèle', q && q.model) +
    '<div class="row2">' + field('eq-install', 'Installé le', q && q.installDate, 'date') + field('eq-warranty', 'Fin de garantie', q && q.warrantyEnd, 'date') + '</div>' +
    field('eq-provider', 'Prestataire habituel', q && q.provider) +
    '<div class="field"><label>Notes</label><textarea id="eq-notes">' + escapeHtml((q && q.notes) || '') + '</textarea></div>' +
    '<div class="modal-actions">' +
      (q ? '<button class="btn btn-danger" id="deleteEquipmentBtn">Supprimer</button>' : '') +
      '<button class="btn btn-ghost" id="cancelBtn">Annuler</button>' +
      '<button class="btn btn-primary" id="saveEquipmentBtn">Enregistrer</button>' +
    '</div>';

  document.getElementById('modalOverlay').classList.add('open');
  document.getElementById('closeModalBtn').onclick = closeModal;
  document.getElementById('cancelBtn').onclick = closeModal;

  var kindSelect = document.getElementById('eq-kind');
  if(!q) kindSelect.onchange = function(){
    var tpl = equipmentTemplate(kindSelect.value);
    document.getElementById('eq-name').value = tpl.kind === 'autre' ? '' : tpl.label;
    Array.prototype.forEach.call(document.querySelectorAll('.eq-type'), function(cb){ cb.checked = tpl.typeIds.indexOf(cb.value) > -1; });
  };

  document.getElementById('saveEquipmentBtn').onclick = async function(){
    var name = document.getElementById('eq-name').value.trim();
    if(!name){ await showAlert('Merci de nommer l\'équipement.'); return; }
    this.disabled = true;

    var typeIds = Array.prototype.filter.call(document.querySelectorAll('.eq-type'), function(cb){ return cb.checked; })
      .map(function(cb){ return cb.value; });
    var intervals = {};
    Array.prototype.forEach.call(document.querySelectorAll('.eq-months'), function(inp){
      var t = inp.getAttribute('data-type');
      if(typeIds.indexOf(t) === -1) return;
      var months = parseInt(inp.value, 10);
      intervals[t] = { months: months > 0 ? months : null };
    });

    attachObviousEntries(propertyId);
    if(!v.equipments) v.equipments = [];
    var target = q ? getEquipment(propertyId, q.id) : null;
    if(!target){ target = { id: genId('eq') }; v.equipments.push(target); }
    target.kind = kindSelect.value;
    target.name = name;
    target.typeIds = typeIds;
    target.intervals = intervals;
    target.model = document.getElementById('eq-model').value.trim();
    target.installDate = document.getElementById('eq-install').value;
    target.warrantyEnd = document.getElementById('eq-warranty').value;
    target.provider = document.getElementById('eq-provider').value.trim();
    target.notes = document.getElementById('eq-notes').value.trim();

    if(!v.enabledTypes) v.enabledTypes = [];
    typeIds.forEach(function(t){ if(v.enabledTypes.indexOf(t) === -1) v.enabledTypes.push(t); });
    attachObviousEntries(propertyId);

    logEvent(propertyId, (q ? 'Équipement modifié : ' : 'Équipement ajouté : ') + name);
    var saved = await persist();
    renderContent();
    openEquipmentModal(propertyId, target.id);
    await warnIfSaveFailed(saved);
  };

  var del = document.getElementById('deleteEquipmentBtn');
  if(del) del.onclick = async function(){
    var ok = await showConfirm('Supprimer "' + q.name + '" ? Ses interventions restent dans l\'historique du bien.', 'Supprimer');
    if(!ok) return;
    attachObviousEntries(propertyId);
    v.equipments = v.equipments.filter(function(x){ return x.id !== q.id; });
    // Si aucun autre équipement ne suit ce type, on libère l'intervention pour
    // qu'elle soit reprise par un équipement recréé plus tard.
    (state.entries[propertyId] || []).forEach(function(e){
      if(e.equipmentId === q.id) e.equipmentId = equipmentsForType(propertyId, e.typeId).length ? 'aucun' : null;
    });
    logEvent(propertyId, 'Équipement supprimé : ' + q.name);
    var saved = await persist();
    closeModal();
    renderContent();
    await warnIfSaveFailed(saved);
  };
}

// ---- Filtre de l'historique par équipement ou type d'équipement ----
function equipmentFilterHtml(propertyId){
  var list = getEquipments(propertyId);
  if(!list.length) return '';
  var current = historyFilters.equipment || 'all';
  function opt(value, label){
    return '<option value="' + value + '"' + (current === value ? ' selected' : '') + '>' + escapeHtml(label) + '</option>';
  }
  var kinds = EQUIPMENT_TEMPLATES.filter(function(t){ return list.some(function(q){ return q.kind === t.kind; }); });
  return '<select id="histFilterEquipment" aria-label="Filtrer par équipement">' + opt('all', 'Tous équipements') +
    '<optgroup label="Équipement">' + list.map(function(q){ return opt(q.id, q.name); }).join('') + '</optgroup>' +
    '<optgroup label="Type d\'équipement">' + kinds.map(function(t){ return opt('kind:' + t.kind, t.label); }).join('') + '</optgroup>' +
    opt('none', 'Sans équipement') + '</select>';
}

function matchesEquipmentFilter(propertyId, entry){
  var f = historyFilters.equipment || 'all';
  if(f === 'all') return true;
  var id = entryEquipmentId(propertyId, entry);
  if(f === 'none') return !id;
  if(f.indexOf('kind:') === 0){
    var q = id && getEquipment(propertyId, id);
    return !!q && q.kind === f.slice(5);
  }
  return id === f;
}
