self.__BUILD_MANIFEST = {
  "__rewrites": {
    "afterFiles": [
      {
        "source": "/ingest/static/:path*"
      },
      {
        "source": "/ingest/:path*"
      },
      {
        "source": "/ingest/decide"
      },
      {
        "source": "/highered/:path*",
        "destination": "/i/:path*"
      },
      {
        "source": "/workforce/:path*",
        "destination": "/i/:path*"
      }
    ],
    "beforeFiles": [],
    "fallback": []
  },
  "sortedPages": [
    "/_app",
    "/_error"
  ]
};self.__BUILD_MANIFEST_CB && self.__BUILD_MANIFEST_CB()