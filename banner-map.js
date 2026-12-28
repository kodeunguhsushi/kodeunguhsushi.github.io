const bannerMapContainer = document.querySelector("#banner-map");
const bannerMapFallback = document.querySelector("#banner-map-fallback");
const bannerCenter = { lat: 37.5224, lng: 126.8947 };
let searchPosition = null;
let updateSearchMarker = () => {};

function createLocationDot() {
  const dot = document.createElement("div");
  dot.className = "current-location-pin";
  dot.setAttribute("aria-hidden", "true");
  return dot;
}

function addLocationButton({ showPosition, onMapClick }) {
  const button = document.querySelector("#locate-me");
  const pickButton = document.querySelector("#pick-location");
  const status = document.querySelector("#location-status");
  const announcement = document.querySelector("#announcement");
  let isPicking = false;

  function setPicking(active) {
    isPicking = active;
    bannerMapContainer.classList.toggle("is-picking", active);
    pickButton.setAttribute("aria-pressed", String(active));
    pickButton.textContent = active ? "위치 선택 취소" : "지도에서 직접 선택";
  }

  button.hidden = false;
  pickButton.addEventListener("click", () => {
    setPicking(!isPicking);
    status.textContent = isPicking ? "지도에서 표시할 위치를 눌러 주세요." : "위치 선택을 취소했어요.";
  });
  onMapClick((lat, lng) => {
    if (!isPicking) return;
    setPicking(false);
    showPosition(lat, lng);
    pickButton.hidden = true;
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
    const denied = "브라우저 설정에서 위치 권한을 허용해 주세요.";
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

function addMapRestaurantSearch() {
  const form = document.querySelector("#map-place-form");
  const queryInput = document.querySelector("#map-place-query");
  const panel = document.querySelector("#map-search-panel");
  const results = document.querySelector("#map-place-results");
  const status = document.querySelector("#map-place-status");
  const writeReview = document.querySelector("#map-write-review");
  const announcement = document.querySelector("#announcement");
  let searchVersion = 0;
  let selectedPlace = null;

  function markSelectedResult(search) {
    const selectedIndex = search.places?.findIndex((place) => place.id === selectedPlace?.id);
    search.querySelectorAll(":scope > gmp-place-item").forEach((card, index) => {
      card.classList.toggle("is-selected", index === selectedIndex);
    });
  }

  function selectPlace(search, place, query, focusAction = false) {
    if (!place?.id) return;
    const name = place.displayName?.trim() || query;
    selectedPlace = { id: place.id, name, location: place.location };
    writeReview.setAttribute("aria-description", name);
    writeReview.hidden = false;
    markSelectedResult(search);
    searchPosition = place.location;
    updateSearchMarker();
    if (focusAction) writeReview.focus();
  }

  writeReview.addEventListener("click", () => {
    if (selectedPlace) startMapReview(selectedPlace);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = queryInput.value.trim();
    if (!query) return;
    const version = ++searchVersion;
    panel.hidden = false;
    results.hidden = true;
    results.replaceChildren();
    selectedPlace = null;
    writeReview.hidden = true;
    status.textContent = "맛집을 검색하고 있어요.";
    announcement.textContent = "";
    searchPosition = null;
    updateSearchMarker();
    const unavailable = "구글맵 검색을 불러오지 못했어요. 잠시 후 다시 검색해 주세요.";
    try {
      const search = await googleRestaurantSearch(query, { includePreview: true });
      if (version !== searchVersion) return;
      search.setAttribute("orientation", "horizontal");
      search.addEventListener("gmp-load", () => {
        if (version !== searchVersion) return;
        const places = search.places || [];
        const count = places.length;
        status.textContent = count
          ? `검색 결과 ${count}곳`
          : "검색 결과가 없어요. 지역이나 상호명을 바꿔 검색해 보세요.";
        results.hidden = !count;
        if (count === 1) {
          selectPlace(search, places[0], query);
        } else if (count && form.contains(document.activeElement)) {
          results.focus();
        }
        if (count !== 1) markSelectedResult(search);
      });
      search.addEventListener("gmp-error", () => {
        if (version !== searchVersion) return;
        results.hidden = true;
        selectedPlace = null;
        writeReview.hidden = true;
        status.textContent = unavailable;
      });
      search.addEventListener("gmp-select", ({ place }) => {
        if (version !== searchVersion) return;
        selectPlace(search, place, query, true);
      });
      results.hidden = false;
      results.append(search);
    } catch {
      if (version === searchVersion) status.textContent = unavailable;
    }
  });
}

const mapReviewPanel = document.querySelector("#map-review-panel");
const mapReviewTitle = document.querySelector("#map-review-title");
const mapReviewList = document.querySelector("#map-review-list");
const mapReviewKey = document.querySelector("#map-review-key");
const mapCategoryFilters = document.querySelector("#map-category-filters");
const mapCategoryStatus = document.querySelector("#map-category-status");
let selectedReviewPin = null;

function closeMapReviews(restoreFocus = false) {
  mapReviewPanel.hidden = true;
  selectedReviewPin?.setAttribute("aria-expanded", "false");
  if (restoreFocus) selectedReviewPin?.focus();
  selectedReviewPin = null;
}

document.querySelector("#map-review-close").addEventListener("click", () => closeMapReviews(true));

function setupReviewCategoryFilters(pins, showPin, framePins) {
  let active = "";
  let ready = false;
  const buttons = new Map();

  function renderFilters() {
    const mappedCategories = new Set(saved.posts
      .filter((review) => review.placeId && review.placeQuery)
      .map((review) => reviewCategoryKey(reviewCategoryName(review))));
    const categories = [
      { key: "", name: "전체" },
      ...rankedReviewCategories().filter(({ key, name }) => name === defaultReviewCategory || mappedCategories.has(key)),
    ];
    const categoryKeys = new Set(categories.map(({ key }) => key));
    for (const [key, button] of buttons) {
      if (categoryKeys.has(key)) continue;
      button.remove();
      buttons.delete(key);
    }
    if (!categoryKeys.has(active)) {
      active = "";
      closeMapReviews();
      refresh();
    }
    for (const { key, name } of categories) {
      if (!buttons.has(key)) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = name;
        button.addEventListener("click", () => {
          if (active === key) return;
          buttons.get(active).setAttribute("aria-pressed", "false");
          active = key;
          button.setAttribute("aria-pressed", "true");
          closeMapReviews();
          searchPosition = null;
          updateSearchMarker();
          refresh(true);
        });
        buttons.set(key, button);
      }
      const button = buttons.get(key);
      button.setAttribute("aria-pressed", String(active === key));
      mapCategoryFilters.append(button);
    }
  }
  renderFilters();
  document.querySelector("#map-category-controls").hidden = false;
  document.addEventListener("review-categories-changed", renderFilters);

  function refresh(frame = false) {
    const visiblePins = [];
    for (const entry of pins.values()) {
      const visible = !active || JSON.parse(entry.pin.dataset.categories).includes(active);
      if (entry.visible !== visible) {
        showPin(entry, visible);
        entry.visible = visible;
      }
      if (visible) visiblePins.push(entry);
    }
    mapReviewKey.hidden = visiblePins.length === 0;
    mapCategoryStatus.hidden = !active || visiblePins.length > 0;
    mapCategoryStatus.textContent = mapCategoryStatus.hidden ? "" : ready
      ? `${buttons.get(active).textContent} 카테고리에 표시할 가게가 없어요.`
      : "후기 위치를 불러오는 중이에요.";
    if (frame && visiblePins.length) framePins(visiblePins);
  }

  return {
    refresh,
    finish(frame) {
      ready = true;
      refresh(frame);
    },
  };
}

function createReviewMapPin({ id, name: mapName, provider }) {
  const reviews = getReviewMapPlaces(provider).get(id)?.reviews;
  if (!reviews?.length) return null;
  const namedReview = provider === "google" && reviews.find((review) => review.restaurant?.trim());
  const name = namedReview ? namedReview.restaurant.trim() : mapName;

  const ratings = reviews.map((review) => review.rating).filter(isReviewRating);
  const average = ratings.length
    ? (ratings.reduce((total, rating) => total + rating, 0) / ratings.length).toLocaleString("ko-KR", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })
    : null;
  const count = `후기 ${reviews.length}개`;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "review-map-pin review-map-pin-count";
  button.dataset.categories = JSON.stringify([...new Set(reviews.map((review) => reviewCategoryKey(reviewCategoryName(review))))]);
  button.title = average ? `${name} · 후기 평균 별점 ${average}점 · ${count}` : `${name} · ${count}`;
  button.setAttribute("aria-label", button.title);
  button.setAttribute("aria-controls", "map-review-panel");
  button.setAttribute("aria-expanded", "false");
  const pinName = document.createElement("span");
  pinName.className = "review-map-pin-name";
  pinName.textContent = name;
  const summary = document.createElement("span");
  summary.className = "review-map-pin-summary";
  summary.classList.toggle("has-rating", Boolean(average));
  summary.textContent = average ? `★ ${average}` : count;
  button.append(pinName, summary);
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    if (selectedReviewPin === button) {
      closeMapReviews(true);
      return;
    }
    selectedReviewPin?.setAttribute("aria-expanded", "false");
    selectedReviewPin = button;
    button.setAttribute("aria-expanded", "true");
    mapReviewTitle.textContent = button.title;
    if (average) {
      const stars = reviewTemplate.content.querySelector(".rating-stars").cloneNode(true);
      stars.style.setProperty("--rating", average);
      mapReviewTitle.replaceChildren(`${name} · 후기 평균 별점 `, stars, ` ${average}점 · ${count}`);
    }
    mapReviewList.replaceChildren(...reviews.map((review) => {
      const item = document.createElement("li");
      const name = displayProfile(review.author).name;
      const author = document.createElement("a");
      author.className = "map-review-author";
      author.href = reviewAuthorUrl(review.author);
      author.textContent = name;
      const link = document.createElement("a");
      link.className = "map-review-link";
      link.href = reviewPageUrl(review.id);
      link.setAttribute("aria-label", `${name}의 후기 보기`);
      link.textContent = review.body;
      item.append(author, link);
      return item;
    }));
    mapReviewPanel.hidden = false;
    mapReviewTitle.focus();
  });
  return button;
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
  const pins = new Map();
  const locations = getReviewMapPlaces();
  let centeredOnNewReview = false;
  const filters = setupReviewCategoryFilters(
    pins,
    ({ overlay }, visible) => overlay.setMap(visible ? map : null),
    (visible) => {
      if (visible.length === 1) {
        map.setLevel(Math.min(map.getLevel(), 5));
        map.setCenter(visible[0].position);
        return;
      }
      const bounds = new maps.LatLngBounds();
      for (const { position } of visible) bounds.extend(position);
      map.setBounds(bounds);
    },
  );

  function updatePin(id, name, position) {
    const previous = pins.get(id);
    const pin = createReviewMapPin({ id, name, provider: "kakao" });
    if (previous?.pin === selectedReviewPin) closeMapReviews();
    if (pin && previous) {
      previous.overlay.setContent(pin);
      pins.set(id, { ...previous, pin });
    } else if (pin) {
      const overlay = new maps.CustomOverlay({ position, content: pin, clickable: true, yAnchor: 1, zIndex: 3 });
      pins.set(id, { overlay, position, pin });
    } else if (previous) {
      previous.overlay.setMap(null);
      pins.delete(id);
    }
    filters.refresh();
    return pin;
  }

  function pinPlace(place) {
    const id = String(place.id);
    const url = kakaoPlaceUrl(id);
    const latitude = Number(place.y);
    const longitude = Number(place.x);
    if (!url || !place.y || !place.x || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

    const position = pins.get(id)?.position || new maps.LatLng(latitude, longitude);
    if (!updatePin(id, place.place_name, position)) return null;
    showReviewPlaceName(place);
    return position;
  }

  document.addEventListener("review-place-posted", ({ detail }) => {
    if (detail.provider === "google") return;
    const position = pinPlace(detail);
    if (!position || !pins.get(String(detail.id))?.visible) return;
    centeredOnNewReview = true;
    map.setLevel(Math.min(map.getLevel(), 5));
    map.setCenter(position);
  });

  const initialPins = [...locations.values()].map(async (place) => {
    const result = await findReviewPlace(places, maps.services.Status, place);
    if (result) pinPlace(result);
  });
  Promise.allSettled(initialPins).then(() => filters.finish(!centeredOnNewReview));
}

function googleStoredLocation(id) {
  return new Promise((resolve) => {
    const details = googlePlaceDetails(id, ["name", "attribution"]);
    // Places UI Kit needs a rendered box before it resolves the place.
    details.classList.add("review-place-lookup");
    details.setAttribute("aria-hidden", "true");
    details.inert = true;
    const timeout = setTimeout(() => finish(null), 6500);
    function finish(location) {
      clearTimeout(timeout);
      details.remove();
      resolve(location);
    }
    details.addEventListener("gmp-load", () => finish(details.place?.location), { once: true });
    details.addEventListener("gmp-error", () => finish(null), { once: true });
    document.body.append(details);
  });
}

async function googleReviewPins(maps, map, AdvancedMarkerElement, LatLngBounds) {
  const markers = new Map();
  let centeredOnNewReview = false;
  const filters = setupReviewCategoryFilters(
    markers,
    ({ marker }, visible) => { marker.map = visible ? map : null; },
    (visible) => {
      if (visible.length === 1) {
        map.setZoom(Math.max(map.getZoom(), 14));
        map.setCenter(visible[0].marker.position);
        return;
      }
      const bounds = new LatLngBounds();
      for (const { marker } of visible) bounds.extend(marker.position);
      map.fitBounds(bounds, 48);
    },
  );

  function addPin({ id, name, position, provider }) {
    const markerId = provider + ":" + id;
    if (!position) return;
    const previous = markers.get(markerId);
    const pin = createReviewMapPin({ id, name, provider });
    if (previous?.pin === selectedReviewPin) closeMapReviews();
    if (!pin) {
      if (previous) {
        previous.marker.map = null;
        markers.delete(markerId);
        filters.refresh();
      }
      return;
    }
    const marker = previous?.marker || new AdvancedMarkerElement({ position, zIndex: 5 });
    marker.position = position;
    marker.replaceChildren(pin);
    const entry = { ...previous, marker, pin };
    markers.set(markerId, entry);
    filters.refresh();
    return entry.visible;
  }

  document.addEventListener("review-place-posted", async ({ detail: place }) => {
    if (place.provider !== "google") return;
    const position = place.location || await googleStoredLocation(place.id);
    if (!position) return;
    closeMapReviews();
    if (!getReviewMapPlaces("google").has(String(place.id))) return;
    if (!addPin({ id: String(place.id), name: place.place_name, position, provider: "google" })) return;
    centeredOnNewReview = true;
    map.setZoom(Math.max(map.getZoom(), 15));
    map.setCenter(position);
  });

  const legacy = getReviewMapPlaces();
  const legacyLoad = legacy.size ? loadKakaoMaps().then(async ({ services }) => {
    const service = new services.Places();
    await Promise.all([...legacy.values()].map(async (place) => {
      const result = await findReviewPlace(service, services.Status, place);
      if (!result) return;
      const lat = Number(result.y);
      const lng = Number(result.x);
      if (!result.y || !result.x || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
      addPin({ id: place.id, name: result.place_name, position: { lat, lng }, provider: "kakao" });
      showReviewPlaceName(result);
    }));
  }) : null;
  const googlePlaces = getReviewMapPlaces("google");
  const googleLoad = maps.importLibrary("places").then(() => Promise.all([...googlePlaces.values()].map(async ({ id, query }) => {
    const position = await googleStoredLocation(id);
    if (!markers.has("google:" + id)) addPin({ id, name: query, position, provider: "google" });
  })));
  await Promise.allSettled([legacyLoad, googleLoad]);
  filters.finish(!centeredOnNewReview && !searchPosition);
}

async function startGoogleMap(maps) {
  const [{ Map: GoogleMap }, { AdvancedMarkerElement, PinElement }, { ControlPosition, LatLngBounds }] = await Promise.all([
    maps.importLibrary("maps"), maps.importLibrary("marker"), maps.importLibrary("core"),
  ]);
  const map = new GoogleMap(bannerMapContainer, {
    center: bannerCenter,
    zoom: 14,
    mapId: googleMapId,
    gestureHandling: "cooperative",
    clickableIcons: false,
    cameraControl: false,
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
    zoomControl: true,
    zoomControlOptions: { position: ControlPosition.TOP_RIGHT },
  });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      listener.remove();
      reject(new Error("구글맵 타일을 불러오지 못했습니다."));
    }, 9000);
    const listener = map.addListener("tilesloaded", () => {
      listener.remove();
      clearTimeout(timeout);
      resolve();
    });
  });
  const marker = new AdvancedMarkerElement({ zIndex: 2 });
  marker.append(createLocationDot());
  const searchMarker = new AdvancedMarkerElement({ zIndex: 4, title: "검색한 매장" });
  searchMarker.append(new PinElement({ background: "#2563df", borderColor: "#fff", glyphColor: "#fff" }));
  const announcement = document.querySelector("#announcement");
  updateSearchMarker = () => {
    if (!searchPosition) {
      searchMarker.map = null;
      return;
    }
    searchMarker.position = searchPosition;
    searchMarker.map = map;
    map.setZoom(Math.max(map.getZoom(), 15));
    map.setCenter(searchPosition);
    announcement.textContent = "지도에 위치를 표시했어요.";
  };
  addLocationButton({
    showPosition(lat, lng) {
      marker.position = { lat, lng };
      marker.map = map;
      map.setZoom(Math.max(map.getZoom(), 15));
      map.setCenter(marker.position);
    },
    onMapClick(handler) {
      map.addListener("click", ({ latLng }) => {
        if (latLng) handler(latLng.lat(), latLng.lng());
      });
    },
  });
  revealMap("google");
  updateSearchMarker();
  googleReviewPins(maps, map, AdvancedMarkerElement, LatLngBounds).catch(() => {});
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

async function startOpenFreeMap() {
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = "./maplibre-gl.css";
  const script = document.createElement("script");
  script.src = "./maplibre-gl.js";
  await Promise.all([stylesheet, script].map((resource) => new Promise((resolve, reject) => {
    resource.addEventListener("load", resolve, { once: true });
    resource.addEventListener("error", reject, { once: true });
    document.head.append(resource);
  })));
  if (!window.maplibregl) throw new Error("대체 지도를 불러오지 못했습니다.");
  let bannerMap;
  try {
    bannerMap = new maplibregl.Map({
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
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("대체 지도 타일을 불러오지 못했습니다.")), 9000);
      bannerMap.once("load", () => {
        clearTimeout(timeout);
        resolve();
      });
    });
    let marker;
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
  } catch (error) {
    bannerMap?.remove();
    throw error;
  }
}

async function startBannerMap() {
  try {
    await startGoogleMap(await loadGoogleMaps());
    return;
  } catch {
    bannerMapContainer.replaceChildren();
  }
  try {
    await startKakaoMap(await loadKakaoMaps());
    return;
  } catch {
    bannerMapContainer.replaceChildren();
  }
  try {
    await startOpenFreeMap();
  } catch {
    bannerMapContainer.replaceChildren();
    bannerMapFallback.hidden = false;
  }
}

function initializeFeedMap() {
  document.removeEventListener("feed-view-opened", initializeFeedMap);
  profileDataReady.then(addMapRestaurantSearch);
  // Load the SDK while the feed fetches data, then render the map after the first feed paint.
  loadGoogleMaps().catch(() => {});
  Promise.race([firstContentReady, accountAccessReady]).then(startBannerMap);
}

if (!bannerMapContainer.closest(".hero").hidden) initializeFeedMap();
else document.addEventListener("feed-view-opened", initializeFeedMap);
