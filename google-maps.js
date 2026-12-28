const googleMapsScript = document.currentScript;
const googleMapId = googleMapsScript.dataset.googleMapId;
let googleMapsRequest;

function loadGoogleMaps() {
  if (googleMapsRequest) return googleMapsRequest;

  googleMapsRequest = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timeout = setTimeout(fail, 8000);

    function fail() {
      clearTimeout(timeout);
      script.remove();
      reject(new Error("구글맵을 불러오지 못했습니다."));
    }

    window.onGodeungeoMapsReady = () => {
      clearTimeout(timeout);
      resolve(window.google.maps);
    };
    window.gm_authFailure = fail;
    const url = new URL("https://maps.googleapis.com/maps/api/js");
    url.search = new URLSearchParams({
      key: googleMapsScript.dataset.googleMapsKey,
      loading: "async",
      callback: "onGodeungeoMapsReady",
      v: "weekly",
      language: "ko",
      region: "KR",
      libraries: "maps,marker",
      map_ids: googleMapId,
    });
    script.src = url.href;
    script.async = true;
    script.onerror = fail;
    document.head.append(script);
  });

  return googleMapsRequest;
}

function googlePlaceUrl(id, name) {
  if (!id || !/^[\w-]+$/.test(id)) return "";
  const params = new URLSearchParams({ api: "1", query: name, query_place_id: id });
  return "https://www.google.com/maps/search/?" + params;
}

function googlePlaceDetails(id, fields) {
  const details = document.createElement("gmp-place-details-compact");
  const request = document.createElement("gmp-place-details-place-request");
  request.setAttribute("place", id);
  details.append(request, ...fields.map((field) => document.createElement("gmp-place-" + field)));
  return details;
}

const googleReviewTitles = new WeakMap();
const googleReviewTitleObserver = "IntersectionObserver" in window ? new IntersectionObserver((entries, observer) => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting && target.isConnected) continue;
    observer.unobserve(target);
    if (isIntersecting) googleReviewTitles.get(target)?.();
    googleReviewTitles.delete(target);
  }
}) : null;

function renderGoogleReviewTitle(heading, fallback, placeId, detailPage) {
  async function loadTitle() {
    try {
      const maps = await loadGoogleMaps();
      await maps.importLibrary("places");
      if (!heading.isConnected) return;
      const details = googlePlaceDetails(placeId, ["name", "attribution"]);
      details.className = "review-google-title";
      details.setAttribute("orientation", "horizontal");
      details.setAttribute("aria-hidden", "true");
      details.inert = true;
      heading.classList.add("has-google-title");
      const discard = () => {
        clearTimeout(timeout);
        details.remove();
        heading.classList.remove("has-google-title");
      };
      const timeout = setTimeout(discard, 8000);
      details.addEventListener("gmp-error", discard, { once: true });
      details.addEventListener("gmp-load", () => {
        clearTimeout(timeout);
        details.removeAttribute("aria-hidden");
        details.inert = false;
        fallback.hidden = detailPage;
        if (!detailPage) {
          fallback.textContent = "후기 보기";
          fallback.setAttribute("aria-label", "이 가게 후기 보기");
        }
        heading.classList.add("google-title-ready");
      }, { once: true });
      heading.prepend(details);
    } catch {
      // Keep the plain review link if the place name cannot load.
    }
  }
  if (googleReviewTitleObserver) {
    googleReviewTitles.set(heading, loadTitle);
    googleReviewTitleObserver.observe(heading);
  } else {
    requestAnimationFrame(loadTitle);
  }
}

async function googleRestaurantSearch(query, { includePreview = false } = {}) {
  const maps = await loadGoogleMaps();
  const { PlaceSearchElement, PlaceTextSearchRequestElement } = await maps.importLibrary("places");
  const search = new PlaceSearchElement({ selectable: true });
  const request = new PlaceTextSearchRequestElement();
  request.textQuery = query;
  request.maxResultCount = 6;
  request.locationBias = { center: { lat: 37.5224, lng: 126.8947 }, radius: 6000 };
  const template = document.createElement("template");
  template.slot = "details-item";
  const fields = ["name", "type", "address"];
  if (includePreview) fields.push("media", "rating");
  template.content.append(...fields.map((field) => document.createElement("gmp-place-" + field)));
  search.append(request, template, document.createElement("gmp-place-attribution"));
  return search;
}
