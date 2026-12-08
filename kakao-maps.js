const kakaoMapsKey = document.currentScript.dataset.kakaoMapsKey;
let kakaoMapsRequest;

function loadKakaoMaps() {
  if (kakaoMapsRequest) return kakaoMapsRequest;
  kakaoMapsRequest = new Promise((resolve, reject) => {
    if (!kakaoMapsKey) {
      reject(new Error("카카오맵 키를 확인해 주세요."));
      return;
    }
    const script = document.createElement("script");
    const timeout = setTimeout(fail, 8000);

    function fail() {
      clearTimeout(timeout);
      script.remove();
      reject(new Error("카카오맵을 불러오지 못했습니다."));
    }

    script.src = "https://dapi.kakao.com/v2/maps/sdk.js?appkey=" + encodeURIComponent(kakaoMapsKey) + "&autoload=false&libraries=services";
    script.onerror = fail;
    script.onload = () => {
      try {
        const maps = window.kakao.maps;
        maps.load(() => {
          clearTimeout(timeout);
          resolve(maps);
        });
      } catch {
        fail();
      }
    };
    document.head.append(script);
  });
  return kakaoMapsRequest;
}
