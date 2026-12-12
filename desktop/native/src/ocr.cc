// 화면 일부를 찍어 Windows 내장 글자 인식(Windows.Media.Ocr)으로 읽는다.
// Python 판 hud_reader.py(mss + winrt OCR)가 하던 일: 아군 궁 쿨 숫자, 증강 선택 창의 증강 이름.
// 게임 화면의 정해진 작은 영역만 찍는다(채팅·시계는 읽지 않는다).
//
//   ocrRegions(regions, langs) → Promise<Array<{ green, lines: [{ text, x, y, w, h }] }>>
//     regions: [{ x, y, w, h, scale, multi }]  화면 물리 픽셀 좌표. scale 배로 키워서 읽는다.
//              multi 가 true 면 langs 의 모든 언어로 읽고, 아니면 첫 언어로만 읽는다.
//     green:   찍은 영역 가운데의 초록 픽셀 비율(궁이 준비된 초록 보석 확인용)
//     lines:   읽은 줄. 좌표는 영역 왼쪽 위 기준, 원래(키우기 전) 픽셀.
#include <windows.h>
#include <node_api.h>

#include <string>
#include <vector>

#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Globalization.h>
#include <winrt/Windows.Graphics.Imaging.h>
#include <winrt/Windows.Media.Ocr.h>
#include <winrt/Windows.Storage.Streams.h>

using namespace winrt;
using namespace winrt::Windows::Media::Ocr;
using namespace winrt::Windows::Graphics::Imaging;

namespace {

struct Region {
  int x = 0, y = 0, w = 0, h = 0, scale = 1;
  bool multi = false;
};

struct Line {
  std::string text;
  double x = 0, y = 0, w = 0, h = 0;
};

struct RegionResult {
  double green = 0;
  std::vector<Line> lines;
};

struct Job {
  std::vector<Region> regions;
  std::vector<std::wstring> langs;
  std::vector<RegionResult> results;
  std::string error;
  napi_deferred deferred = nullptr;
  napi_async_work work = nullptr;
};

std::string Utf8(const std::wstring_view& w) {
  if (w.empty()) return {};
  int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), nullptr, 0, nullptr, nullptr);
  std::string s(n, '\0');
  WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), s.data(), n, nullptr, nullptr);
  return s;
}

// 화면(모든 모니터를 합친 좌표)에서 영역을 scale 배로 키워 BGRA 로 찍는다.
bool Capture(const Region& r, int& outW, int& outH, std::vector<uint8_t>& pixels) {
  outW = r.w * r.scale;
  outH = r.h * r.scale;
  if (outW <= 0 || outH <= 0 || outW > 8000 || outH > 8000) return false;
  HDC screen = GetDC(nullptr);
  if (!screen) return false;
  HDC mem = CreateCompatibleDC(screen);
  BITMAPINFO bi{};
  bi.bmiHeader.biSize = sizeof(bi.bmiHeader);
  bi.bmiHeader.biWidth = outW;
  bi.bmiHeader.biHeight = -outH;  // 위에서 아래로
  bi.bmiHeader.biPlanes = 1;
  bi.bmiHeader.biBitCount = 32;
  bi.bmiHeader.biCompression = BI_RGB;
  void* bits = nullptr;
  HBITMAP bmp = CreateDIBSection(screen, &bi, DIB_RGB_COLORS, &bits, nullptr, 0);
  bool ok = false;
  if (bmp && bits) {
    HGDIOBJ old = SelectObject(mem, bmp);
    SetStretchBltMode(mem, HALFTONE);
    SetBrushOrgEx(mem, 0, 0, nullptr);
    ok = StretchBlt(mem, 0, 0, outW, outH, screen, r.x, r.y, r.w, r.h, SRCCOPY | CAPTUREBLT) != 0;
    if (ok) {
      size_t size = static_cast<size_t>(outW) * outH * 4;
      pixels.assign(static_cast<uint8_t*>(bits), static_cast<uint8_t*>(bits) + size);
      for (size_t i = 3; i < size; i += 4) pixels[i] = 255;
    }
    SelectObject(mem, old);
  }
  if (bmp) DeleteObject(bmp);
  DeleteDC(mem);
  ReleaseDC(nullptr, screen);
  return ok;
}

// hud_reader.green_ready: 가운데(가로 30~70%, 세로 25~70%)에서 초록 픽셀 비율
double GreenRatio(const std::vector<uint8_t>& p, int w, int h) {
  int x0 = static_cast<int>(w * 0.3), x1 = static_cast<int>(w * 0.7);
  int y0 = static_cast<int>(h * 0.25), y1 = static_cast<int>(h * 0.7);
  long total = 0, green = 0;
  for (int y = y0; y < y1; y++) {
    for (int x = x0; x < x1; x++) {
      const uint8_t* px = &p[(static_cast<size_t>(y) * w + x) * 4];
      double b = px[0], g = px[1], r = px[2];
      total++;
      if (g > 110 && g > r * 1.3 && g > b * 1.05) green++;
    }
  }
  return total ? static_cast<double>(green) / total : 0;
}

void Execute(napi_env, void* data) {
  Job* job = static_cast<Job*>(data);
  try {
    static thread_local bool apartment = false;
    if (!apartment) {
      try {
        init_apartment(apartment_type::multi_threaded);
      } catch (...) {
        // 이미 초기화된 스레드면 그대로 쓴다
      }
      apartment = true;
    }
    std::vector<OcrEngine> engines;
    for (const auto& tag : job->langs) {
      try {
        winrt::Windows::Globalization::Language language{hstring(tag)};
        if (OcrEngine::IsLanguageSupported(language)) {
          auto engine = OcrEngine::TryCreateFromLanguage(language);
          if (engine) engines.push_back(engine);
        }
      } catch (...) {
      }
    }
    if (engines.empty()) {
      auto engine = OcrEngine::TryCreateFromUserProfileLanguages();
      if (engine) engines.push_back(engine);
    }
    if (engines.empty()) {
      job->error = "no-ocr-language";
      return;
    }
    for (const auto& region : job->regions) {
      RegionResult result;
      int w = 0, h = 0;
      std::vector<uint8_t> pixels;
      if (!Capture(region, w, h, pixels)) {
        job->results.push_back(result);
        continue;
      }
      result.green = GreenRatio(pixels, w, h);
      winrt::Windows::Storage::Streams::Buffer buffer(static_cast<uint32_t>(pixels.size()));
      memcpy(buffer.data(), pixels.data(), pixels.size());
      buffer.Length(static_cast<uint32_t>(pixels.size()));
      SoftwareBitmap bitmap =
          SoftwareBitmap::CreateCopyFromBuffer(buffer, BitmapPixelFormat::Bgra8, w, h, BitmapAlphaMode::Premultiplied);
      size_t count = region.multi ? engines.size() : 1;
      for (size_t i = 0; i < count; i++) {
        OcrResult ocr = engines[i].RecognizeAsync(bitmap).get();
        for (const auto& line : ocr.Lines()) {
          Line out;
          out.text = Utf8(line.Text());
          double left = 1e9, top = 1e9, right = -1e9, bottom = -1e9;
          for (const auto& word : line.Words()) {
            auto rect = word.BoundingRect();
            left = (std::min)(left, static_cast<double>(rect.X));
            top = (std::min)(top, static_cast<double>(rect.Y));
            right = (std::max)(right, static_cast<double>(rect.X + rect.Width));
            bottom = (std::max)(bottom, static_cast<double>(rect.Y + rect.Height));
          }
          if (right >= left) {
            out.x = left / region.scale;
            out.y = top / region.scale;
            out.w = (right - left) / region.scale;
            out.h = (bottom - top) / region.scale;
          }
          result.lines.push_back(std::move(out));
        }
      }
      bitmap.Close();
      job->results.push_back(std::move(result));
    }
  } catch (const hresult_error& e) {
    job->error = Utf8(e.message());
  } catch (...) {
    job->error = "ocr-failed";
  }
}

void SetNumber(napi_env env, napi_value obj, const char* key, double v) {
  napi_value n;
  napi_create_double(env, v, &n);
  napi_set_named_property(env, obj, key, n);
}

void Complete(napi_env env, napi_status, void* data) {
  Job* job = static_cast<Job*>(data);
  if (!job->error.empty()) {
    napi_value msg, err;
    napi_create_string_utf8(env, job->error.c_str(), NAPI_AUTO_LENGTH, &msg);
    napi_create_error(env, nullptr, msg, &err);
    napi_reject_deferred(env, job->deferred, err);
  } else {
    napi_value list;
    napi_create_array_with_length(env, job->results.size(), &list);
    for (size_t i = 0; i < job->results.size(); i++) {
      const auto& r = job->results[i];
      napi_value item, lines;
      napi_create_object(env, &item);
      SetNumber(env, item, "green", r.green);
      napi_create_array_with_length(env, r.lines.size(), &lines);
      for (size_t j = 0; j < r.lines.size(); j++) {
        const auto& l = r.lines[j];
        napi_value line, text;
        napi_create_object(env, &line);
        napi_create_string_utf8(env, l.text.c_str(), l.text.size(), &text);
        napi_set_named_property(env, line, "text", text);
        SetNumber(env, line, "x", l.x);
        SetNumber(env, line, "y", l.y);
        SetNumber(env, line, "w", l.w);
        SetNumber(env, line, "h", l.h);
        napi_set_element(env, lines, static_cast<uint32_t>(j), line);
      }
      napi_set_named_property(env, item, "lines", lines);
      napi_set_element(env, list, static_cast<uint32_t>(i), item);
    }
    napi_resolve_deferred(env, job->deferred, list);
  }
  napi_delete_async_work(env, job->work);
  delete job;
}

int IntProp(napi_env env, napi_value obj, const char* key, int fallback) {
  napi_value v;
  bool has = false;
  napi_has_named_property(env, obj, key, &has);
  if (!has) return fallback;
  napi_get_named_property(env, obj, key, &v);
  double d = fallback;
  if (napi_get_value_double(env, v, &d) != napi_ok) return fallback;
  return static_cast<int>(d);
}

bool BoolProp(napi_env env, napi_value obj, const char* key) {
  napi_value v;
  bool has = false, out = false;
  napi_has_named_property(env, obj, key, &has);
  if (!has) return false;
  napi_get_named_property(env, obj, key, &v);
  napi_get_value_bool(env, v, &out);
  return out;
}

}  // namespace

napi_value OcrRegions(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  Job* job = new Job();
  uint32_t n = 0;
  if (argc >= 1) napi_get_array_length(env, argv[0], &n);
  for (uint32_t i = 0; i < n && i < 16; i++) {
    napi_value obj;
    napi_get_element(env, argv[0], i, &obj);
    Region r;
    r.x = IntProp(env, obj, "x", 0);
    r.y = IntProp(env, obj, "y", 0);
    r.w = IntProp(env, obj, "w", 0);
    r.h = IntProp(env, obj, "h", 0);
    r.scale = (std::max)(1, (std::min)(6, IntProp(env, obj, "scale", 1)));
    r.multi = BoolProp(env, obj, "multi");
    job->regions.push_back(r);
  }
  uint32_t langCount = 0;
  if (argc >= 2) napi_get_array_length(env, argv[1], &langCount);
  for (uint32_t i = 0; i < langCount && i < 4; i++) {
    napi_value v;
    napi_get_element(env, argv[1], i, &v);
    size_t len = 0;
    napi_get_value_string_utf16(env, v, nullptr, 0, &len);
    std::u16string s(len + 1, u'\0');
    napi_get_value_string_utf16(env, v, s.data(), len + 1, &len);
    s.resize(len);
    job->langs.emplace_back(reinterpret_cast<const wchar_t*>(s.data()), len);
  }
  napi_value promise, name;
  napi_create_promise(env, &job->deferred, &promise);
  napi_create_string_utf8(env, "pinglee-ocr", NAPI_AUTO_LENGTH, &name);
  napi_create_async_work(env, nullptr, name, Execute, Complete, job, &job->work);
  napi_queue_async_work(env, job->work);
  return promise;
}
