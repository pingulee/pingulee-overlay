{
  "targets": [
    {
      "target_name": "pinglee_native",
      "sources": ["src/addon.cc"],
      "defines": ["UNICODE", "_UNICODE", "WIN32_LEAN_AND_MEAN", "NAPI_VERSION=8"],
      "libraries": ["user32.lib"],
      "msvs_settings": {
        "VCCLCompilerTool": { "AdditionalOptions": ["/utf-8"], "ExceptionHandling": 1 }
      }
    }
  ]
}
