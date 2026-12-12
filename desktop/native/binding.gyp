{
  "targets": [
    {
      "target_name": "pinglee_native",
      "sources": ["src/addon.cc", "src/ocr.cc"],
      "defines": ["UNICODE", "_UNICODE", "WIN32_LEAN_AND_MEAN", "NAPI_VERSION=8"],
      "libraries": ["user32.lib", "gdi32.lib", "windowsapp.lib"],
      "msvs_settings": {
        "VCCLCompilerTool": { "AdditionalOptions": ["/utf-8", "/std:c++17", "/permissive-", "/bigobj"], "ExceptionHandling": 1 }
      }
    }
  ]
}
