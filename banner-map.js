const bannerMapContainer = document.querySelector("#banner-map");
const bannerMapFallback = document.querySelector("#banner-map-fallback");
const bannerCenter = { lat: 37.5224, lng: 126.8947 };
const exampleReviewPlace = { id: "151530971", query: "동꾼" };

function createLocationDot() {
  const dot = document.createElement("div");
  dot.className = "current-location-pin";
  dot.setAttribute("aria-hidden", "true");
  return dot;
}

function addLocationButton({ showPosition, onMapClick }) {
  const controls = document.querySelector("#map-location");
  const button = document.querySelector("#locate-me");
  const pickButton = document.querySelector("#pick-location");
  const status = document.querySelector("#location-status");
  const announcement = document.querySelector("#announcement");
  let isPicking = false;

  function setPicking(active) {
    isPicking = active;
    bannerMapContainer.classList.toggle("is-picking", active);
    pickButton.setAttribute("aria-pressed", String(active));
    pickButton.textContent = active ? "위치 선택 취소" : "지도에서 위치 선택";
  }

  controls.hidden = false;
  pickButton.addEventListener("click", () => {
    setPicking(!isPicking);
    status.textContent = isPicking ? "지도에서 표시할 위치를 눌러 주세요." : "위치 선택을 취소했어요.";
  });
  onMapClick((lat, lng) => {
    if (!isPicking) return;
    setPicking(false);
    showPosition(lat, lng);
    status.textContent = "";
    announcement.textContent = "선택한 위치를 지도에 표시했어요.";
  });

  button.addEventListener("click", () => {
    setPicking(false);
    pickButton.hidden = true;
    if (!navigator.geolocation) {
      status.textContent = "이 브라우저에서는 현재 위치를 확인할 수 없어요.";
      pickButton.hidden = false;
      return;
    }

    button.disabled = true;
    status.textContent = "현재 위치를 확인하고 있어요.";
    let finished = false;
    const unavailable = "기기에서 위치를 받지 못했어요. 위치 서비스를 켜거나 Safari·Chrome에서 다시 시도해 주세요.";
    const denied = "이 사이트의 위치 권한이 꺼져 있어요. 브라우저의 사이트 설정에서 허용해 주세요.";
    const deadline = setTimeout(() => finish(unavailable, true), 25000);

    function finish(message, canPick) {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      button.disabled = false;
      status.textContent = message;
      pickButton.hidden = !canPick;
    }

    function found({ coords }) {
      if (finished) return;
      showPosition(coords.latitude, coords.longitude);
      button.setAttribute("aria-label", "내 위치 다시 찾기");
      button.title = "내 위치 다시 찾기";
      finish("", false);
      announcement.textContent = "현재 위치를 지도에 표시했어요.";
    }

    function requestLocation(highAccuracy) {
      try {
        navigator.geolocation.getCurrentPosition(found, (error) => {
          if (finished) return;
          if (error.code === 1) {
            finish(denied, true);
          } else if (!highAccuracy) {
            status.textContent = "위치 서비스로 다시 확인하고 있어요.";
            requestLocation(true);
          } else {
            finish(unavailable, true);
          }
        }, { enableHighAccuracy: highAccuracy, maximumAge: highAccuracy ? 0 : 60000, timeout: highAccuracy ? 13000 : 6000 });
      } catch {
        finish(unavailable, true);
      }
    }

    requestLocation(false);
  });
}

function revealMap(provider) {
  bannerMapContainer.dataset.provider = provider;
  bannerMapContainer.inert = false;
  bannerMapFallback.hidden = true;
}

function findReviewPlace(places, statusCodes, { id, query }) {
  return new Promise((resolve) => {
    let active = true;
    const deadline = setTimeout(() => finish(null), 6000);

    function finish(place) {
      active = false;
      clearTimeout(deadline);
      resolve(place);
    }

    try {
      places.keywordSearch(query, (results, status, pagination) => {
        if (!active) return;
        const match = status === statusCodes.OK && results?.find((place) => String(place.id) === id);
        if (!match && status === statusCodes.OK && pagination?.hasNextPage) {
          pagination.nextPage();
          return;
        }
        finish(match || null);
      }, { size: 15 });
    } catch {
      finish(null);
    }
  });
}

function addReviewPins(maps, map) {
  if (!maps.services?.Places) return;
  const places = new maps.services.Places();
  const positions = new Map();
  let centeredOnNewReview = false;

  function pinPlace(place) {
    const id = String(place.id);
    if (positions.has(id)) return positions.get(id);
    const url = kakaoPlaceUrl(id);
    const latitude = Number(place.y);
    const longitude = Number(place.x);
    if (!url || !place.y || !place.x || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

    const position = new maps.LatLng(latitude, longitude);
    const link = document.createElement("a");
    link.className = "review-map-pin";
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = place.place_name;
    link.setAttribute("aria-label", place.place_name + " 지도 핀, 카카오맵에서 보기");
    new maps.CustomOverlay({ map, position, content: link, clickable: true, yAnchor: 1, zIndex: 3 });
    positions.set(id, position);
    showReviewPlaceName(place);
    return position;
  }

  document.addEventListener("review-place-posted", ({ detail }) => {
    const position = pinPlace(detail);
    if (!position) return;
    centeredOnNewReview = true;
    map.setLevel(Math.min(map.getLevel(), 5));
    map.setCenter(position);
  });

  const locations = new Map(getReviewMapPlaces().map((place) => [place.id, place]));
  locations.set(exampleReviewPlace.id, exampleReviewPlace);
  const initialPins = [...locations.values()].map(async (place) => {
    const result = await findReviewPlace(places, maps.services.Status, place);
    if (result) pinPlace(result);
  });
  Promise.all(initialPins).then(() => {
    if (centeredOnNewReview || !positions.size) return;
    if (positions.size === 1) {
      map.setCenter(positions.values().next().value);
      return;
    }
    const bounds = new maps.LatLngBounds();
    for (const position of positions.values()) bounds.extend(position);
    map.setBounds(bounds);
  });
}

function startKakaoMap(maps) {
  const map = new maps.Map(bannerMapContainer, {
    center: new maps.LatLng(bannerCenter.lat, bannerCenter.lng),
    level: 5,
    scrollwheel: false,
  });
  map.addControl(new maps.ZoomControl(), maps.ControlPosition.TOPRIGHT);
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      maps.event.removeListener(map, "tilesloaded", onTilesLoaded);
      reject(new Error("카카오맵 타일을 불러오지 못했습니다."));
    }, 8000);
    function onTilesLoaded() {
      maps.event.removeListener(map, "tilesloaded", onTilesLoaded);
      clearTimeout(timeout);
      resolve(map);
    }
    maps.event.addListener(map, "tilesloaded", onTilesLoaded);
  }).then(() => {
    let marker;
    addLocationButton({
      showPosition(lat, lng) {
        const position = new maps.LatLng(lat, lng);
        if (!marker) {
          marker = new maps.CustomOverlay({ map, position, content: createLocationDot(), zIndex: 2 });
        } else {
          marker.setPosition(position);
        }
        map.setLevel(Math.min(map.getLevel(), 4));
        map.setCenter(position);
      },
      onMapClick(handler) {
        maps.event.addListener(map, "click", ({ latLng }) => handler(latLng.getLat(), latLng.getLng()));
      },
    });
    revealMap("kakao");
    addReviewPins(maps, map);
  });
}

function startOpenFreeMap() {
  if (!window.maplibregl) return;
  try {
    const bannerMap = new maplibregl.Map({
      container: bannerMapContainer,
      style: "https://tiles.openfreemap.org/styles/positron",
      center: [bannerCenter.lng, bannerCenter.lat],
      zoom: 14,
      scrollZoom: false,
      dragRotate: false,
      touchPitch: false,
      cooperativeGestures: true,
      attributionControl: false,
      locale: {
        "AttributionControl.ToggleAttribution": "지도 출처 표시",
        "NavigationControl.ZoomIn": "지도 확대",
        "NavigationControl.ZoomOut": "지도 축소",
      },
    });
    bannerMap.touchZoomRotate.disableRotation();
    bannerMap.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    bannerMap.addControl(new maplibregl.AttributionControl({ compact: true }), "top-left");
    bannerMap.getCanvas().setAttribute("aria-label", "문래·영등포 지도");
    let marker;
    bannerMap.once("style.load", () => {
      addLocationButton({
        showPosition(lat, lng) {
          const position = [lng, lat];
          if (!marker) {
            marker = new maplibregl.Marker({ element: createLocationDot() }).setLngLat(position).addTo(bannerMap);
          } else {
            marker.setLngLat(position);
          }
          bannerMap.jumpTo({ center: position, zoom: Math.max(bannerMap.getZoom(), 15) });
        },
        onMapClick(handler) {
          bannerMap.on("click", ({ lngLat }) => handler(lngLat.lat, lngLat.lng));
        },
      });
      revealMap("openfreemap");
    });
  } catch {
    bannerMapContainer.replaceChildren();
  }
}

loadKakaoMaps().then(startKakaoMap).catch(() => {
  bannerMapContainer.replaceChildren();
  startOpenFreeMap();
});
