let map;
let kmlLayer = null;
let bufferLayer = null;
let kmlGeoJson = null;

// Datos originales de cada capa
let localitiesData = null;
let atlasData = null;
let municipiosData = null;
let regionesData = null;
let ranData = null;
let lenguasData = null; // Nueva capa

// Capas recortadas
let clippedLocalitiesLayer = null;
let clippedAtlasLayer = null;
let clippedMunicipiosLayer = null;
let clippedRegionesLayer = null;
let clippedRanLayer = null;
let clippedLenguasLayer = null; // Nueva capa

// Control de capas
let overlaysControl = null;

document.addEventListener('DOMContentLoaded', () => {
    map = L.map("map").setView([24.1, -102], 6);

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    overlaysControl = L.control.layers(null, null, { collapsed: false }).addTo(map);

    const urls = {
        localidades: 'http://localhost:8080/geoserver/proyecto/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=proyecto%3Alocalidades_4326&outputFormat=application%2Fjson',
        atlas: 'http://localhost:8080/geoserver/proyecto/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=proyecto%3Aatlaspueblosindigenas&outputFormat=application%2Fjson',
        municipios: 'http://localhost:8080/geoserver/proyecto/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=proyecto%3Amunicipios_4326&outputFormat=application%2Fjson',
        regiones: 'http://localhost:8080/geoserver/proyecto/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=proyecto%3Aregionesindigenas&outputFormat=application%2Fjson',
        ran: 'http://localhost:8080/geoserver/proyecto/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=proyecto%3Aran_4326&outputFormat=application%2Fjson',
        lenguas: 'http://localhost:8080/geoserver/proyecto/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=proyecto%3Alenguasindigenas&outputFormat=application%2Fjson'
    };

    const kmlFileInput = document.getElementById('kmlFile');
    const uploadKmlBtn = document.getElementById('uploadKmlBtn');
    const performClipBtn = document.getElementById('performClipBtn');
    const clearMapBtn = document.getElementById('clearMap');
    const areaTypeSelect = document.getElementById('areaType');

    const listDivs = {
        localidades: createCollapsible("Localidades (CVEGEO)"),
        atlas: createCollapsible("Atlas pueblos indígenas (CVEGEO)"),
        municipios: createCollapsible("Municipios (CVEGEO)"),
        regiones: createCollapsible("Regiones indígenas (Name)"),
        ran: createCollapsible("RAN (Clv_Unica)"),
        lenguas: createCollapsible("Lenguas indígenas (Lengua)")
    };

    // Añadir listas al sidebar
    const sidebar = document.getElementById('sidebar');
    Object.values(listDivs).forEach(div => sidebar.appendChild(div.container));

    async function loadData() {
        try {
            [localitiesData, atlasData, municipiosData, regionesData, ranData, lenguasData] = await Promise.all([
                fetch(urls.localidades).then(r => r.json()),
                fetch(urls.atlas).then(r => r.json()),
                fetch(urls.municipios).then(r => r.json()),
                fetch(urls.regiones).then(r => r.json()),
                fetch(urls.ran).then(r => r.json()),
                fetch(urls.lenguas).then(r => r.json())
            ]);
            console.log("Todas las capas cargadas correctamente.");
        } catch (err) {
            console.error("Error cargando capas:", err);
            alert("Error al cargar capas desde GeoServer.");
        }
    }
    loadData();

    function createCollapsible(title) {
        const container = document.createElement('div');
        container.classList.add('control-group');

        const header = document.createElement('h3');
        header.textContent = title;
        header.style.cursor = "pointer";
        header.style.background = "#eee";
        header.style.padding = "5px";
        header.style.borderRadius = "4px";

        const content = document.createElement('div');
        content.style.display = "none";
        content.innerHTML = "<p>Lista vacía.</p>";

        header.addEventListener('click', () => {
            content.style.display = (content.style.display === "none") ? "block" : "none";
        });

        container.appendChild(header);
        container.appendChild(content);
        return { container, content, headerTitle: title, header };
    }

    function updateList(listObj, features, propertyName) {
        listObj.content.innerHTML = "";
        listObj.header.textContent = `${listObj.headerTitle} — ${features.length}`;
        if (features.length === 0) {
            listObj.content.innerHTML = "<p>No se encontraron elementos.</p>";
            return;
        }
        const ul = document.createElement('ul');
        features.forEach(f => {
            if (f.properties[propertyName]) {
                const li = document.createElement('li');
                li.textContent = f.properties[propertyName];
                ul.appendChild(li);
            }
        });
        listObj.content.appendChild(ul);
    }

    function clearAllLayers() {
        [kmlLayer, bufferLayer, clippedLocalitiesLayer, clippedAtlasLayer, clippedMunicipiosLayer, clippedRegionesLayer, clippedRanLayer, clippedLenguasLayer]
            .forEach(layer => { if (layer) map.removeLayer(layer); });

        kmlLayer = bufferLayer = clippedLocalitiesLayer = clippedAtlasLayer = clippedMunicipiosLayer = clippedRegionesLayer = clippedRanLayer = clippedLenguasLayer = null;
        kmlGeoJson = null;

        Object.values(listDivs).forEach(obj => {
            obj.content.innerHTML = "<p>Lista vacía.</p>";
            obj.header.textContent = `${obj.headerTitle} — 0`;
        });
        uploadKmlBtn.disabled = true;
        performClipBtn.disabled = true;

        if (overlaysControl) {
            map.removeControl(overlaysControl);
        }
        overlaysControl = L.control.layers(null, null, { collapsed: false }).addTo(map);
    }

    function processKmlFile(file) {
        const reader = new FileReader();
        reader.onload = e => {
            try {
                const kmlDom = new DOMParser().parseFromString(e.target.result, 'text/xml');
                kmlGeoJson = toGeoJSON.kml(kmlDom);
                const kmlPolygon = kmlGeoJson.features.find(f => f.geometry.type.includes('Polygon'));
                if (!kmlPolygon) return alert("El KML no contiene un polígono válido.");

                if (kmlLayer) map.removeLayer(kmlLayer);
                kmlLayer = L.geoJSON(kmlPolygon, {
                    style: { color: '#ff7800', weight: 3, fillColor: '#ffa500', fillOpacity: 0.2 }
                }).addTo(map);
                map.fitBounds(kmlLayer.getBounds());
                performClipBtn.disabled = false;
            } catch (err) {
                console.error(err);
                alert("Error procesando el KML.");
            }
        };
        reader.readAsText(file);
    }

    function clipLayer(data, propertyName, styleOptions, popupFormatter, clipAreaOverride) {
        const clipGeom = clipAreaOverride || kmlGeoJson.features.find(f => f.geometry.type.includes('Polygon'));
        const clipped = data.features.filter(f => turf.booleanIntersects(f.geometry, clipGeom.geometry));
        const layer = L.geoJSON(turf.featureCollection(clipped), styleOptions);
        if (popupFormatter) {
            layer.eachLayer(l => {
                const props = l.feature.properties;
                l.bindPopup(popupFormatter(props));
            });
        }
        return { clipped, layer };
    }

    function performClipping() {
        if (!kmlGeoJson) return alert("Falta archivo KML.");

        const kmlPolygon = kmlGeoJson.features.find(f => f.geometry.type.includes('Polygon'));
        let clipArea = kmlPolygon;

        if (areaTypeSelect.value === 'nucleo') {
            try {
                clipArea = turf.buffer(kmlPolygon, 0.5, { units: 'kilometers' });
                if (bufferLayer) map.removeLayer(bufferLayer);
                bufferLayer = L.geoJSON(clipArea, {
                    style: { color: '#0078ff', weight: 2, fillColor: '#0078ff', fillOpacity: 0.1 }
                }).addTo(map);
            } catch (err) {
                console.error("Error creando buffer:", err);
                alert("No se pudo crear el buffer.");
                return;
            }
        }

        [clippedLocalitiesLayer, clippedAtlasLayer, clippedMunicipiosLayer, clippedRegionesLayer, clippedRanLayer, clippedLenguasLayer]
            .forEach(layer => { if (layer) map.removeLayer(layer); });

        const locResult = clipLayer(localitiesData, "CVEGEO",
            { pointToLayer: (f, latlng) => L.circleMarker(latlng, { radius: 6, fillColor: '#008000', color: '#000', weight: 1, opacity: 1, fillOpacity: 0.8 }) },
            p => `Localidad: ${p.NOM_LOC}<br>CVEGEO: ${p.CVEGEO}`, clipArea);
        clippedLocalitiesLayer = locResult.layer.addTo(map);
        overlaysControl.addOverlay(clippedLocalitiesLayer, "Localidades");
        updateList(listDivs.localidades, locResult.clipped, "CVEGEO");

        const atlasResult = clipLayer(atlasData, "CVEGEO",
            { pointToLayer: (f, latlng) => L.circleMarker(latlng, { radius: 5, fillColor: '#ff00ff', color: '#000', weight: 1, opacity: 1, fillOpacity: 0.8 }) },
            p => `CVEGEO: ${p.CVEGEO}`, clipArea);
        clippedAtlasLayer = atlasResult.layer.addTo(map);
        overlaysControl.addOverlay(clippedAtlasLayer, "Atlas Pueblos Indígenas");
        updateList(listDivs.atlas, atlasResult.clipped, "CVEGEO");

        const munResult = clipLayer(municipiosData, "CVEGEO",
            { style: { color: '#0000ff', weight: 2, fillOpacity: 0.1 } },
            p => `Municipio: ${p.NOM_MUN}<br>CVEGEO: ${p.CVEGEO}`, clipArea);
        clippedMunicipiosLayer = munResult.layer.addTo(map);
        overlaysControl.addOverlay(clippedMunicipiosLayer, "Municipios");
        updateList(listDivs.municipios, munResult.clipped, "CVEGEO");

        const regResult = clipLayer(regionesData, "Name",
            { style: { color: '#ffa500', weight: 2, fillOpacity: 0.1 } },
            p => `Región: ${p.Name}`, clipArea);
        clippedRegionesLayer = regResult.layer.addTo(map);
        overlaysControl.addOverlay(clippedRegionesLayer, "Regiones Indígenas");
        updateList(listDivs.regiones, regResult.clipped, "Name");

        const ranResult = clipLayer(ranData, "Clv_Unica",
            { style: { color: '#ff0000', weight: 2, fillOpacity: 0.1 } },
            p => `Clave Única: ${p.Clv_Unica}`, clipArea);
        clippedRanLayer = ranResult.layer.addTo(map);
        overlaysControl.addOverlay(clippedRanLayer, "RAN");
        updateList(listDivs.ran, ranResult.clipped, "Clv_Unica");

        const lenguasResult = clipLayer(lenguasData, "Lengua",
            { pointToLayer: (f, latlng) => L.circleMarker(latlng, { radius: 5, fillColor: '#00ffff', color: '#000', weight: 1, opacity: 1, fillOpacity: 0.8 }) },
            p => `Lengua: ${p.Lengua}`, clipArea);
        clippedLenguasLayer = lenguasResult.layer.addTo(map);
        overlaysControl.addOverlay(clippedLenguasLayer, "Lenguas Indígenas");
        updateList(listDivs.lenguas, lenguasResult.clipped, "Lengua");

        map.fitBounds(clipArea ? L.geoJSON(clipArea).getBounds() : kmlLayer.getBounds());
    }

    kmlFileInput.addEventListener('change', () => uploadKmlBtn.disabled = kmlFileInput.files.length === 0);
    uploadKmlBtn.addEventListener('click', () => {
        if (kmlFileInput.files[0]) processKmlFile(kmlFileInput.files[0]);
    });
    performClipBtn.addEventListener('click', performClipping);
    clearMapBtn.addEventListener('click', clearAllLayers);
});