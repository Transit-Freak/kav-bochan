/* דרגות ומשימות — לכל האתר (שלמה 02.12). נקודות על שימוש בכלים, משימות, ודרגה שעולה בדרך.
   הכל נשמר רק בדפדפן הזה (localStorage, kb.ranks) — בלי שרת, בלי מעקב, בלי טבלת מובילים.
   נטען מ-a11y.js בכל דף. כלי שרוצה לדווח על פעולה: window.KBRanks && KBRanks.hit('שם') (מונה) — ראו MISSIONS.
   הסמלים: Mingcute Fill מ-Streamline (חינמי), רק הקואורדינטות (נבדקו: path בלבד). הדף: ranks/ */
(function (g) {
  if (g.KBRanks) return;
  var KEY = 'kb.ranks', DAY = 864e5;
  const SL = {"announcement": ["M15.992 3.013C17.326 2.236 19 3.197 19 4.741V8a3 3 0 1 1 0 6v3c0 1.648 -1.881 2.589 -3.2 1.6l-2.06 -1.546A8.658 8.658 0 0 0 10 15.446v2.844a2.71 2.71 0 0 1 -5.316 0.744l-1.57 -5.496a4.7 4.7 0 0 1 3.326 -7.73l3.018 -0.168a9.344 9.344 0 0 0 4.19 -1.259l2.344 -1.368ZM5.634 15.078l0.973 3.407A0.71 0.71 0 0 0 8 18.29v-3.01l-1.56 -0.087a4.723 4.723 0 0 1 -0.806 -0.115ZM20 11a1 1 0 0 0 -1 -1v2a1 1 0 0 0 1 -1Z"], "bus-2": ["M18.93 5a3 3 0 0 1 2.38 1.173l0.116 0.163 1.07 1.605a3 3 0 0 1 0.496 1.443l0.008 0.222V16a2 2 0 0 1 -1.85 1.995L21 18h-0.17a3.001 3.001 0 0 1 -5.592 0.172L15.17 18H8.829a3.001 3.001 0 0 1 -5.591 0.172L3.17 18H3a2 2 0 0 1 -1.995 -1.85L1 16V8a3 3 0 0 1 2.824 -2.995L4 5h14.93ZM18 16a1 1 0 1 0 0 2 1 1 0 0 0 0 -2ZM6 16a1 1 0 1 0 0 2 1 1 0 0 0 0 -2Zm12.93 -9H18v4h3V9.606a1 1 0 0 0 -0.168 -0.555l-1.07 -1.606A1 1 0 0 0 18.93 7ZM6 7H4a1 1 0 0 0 -0.993 0.883L3 8v2h3V7Zm5 0H8v3h3V7Zm5 0h-3v3h3V7Z"], "bus": ["M11.022 3H18a3 3 0 0 1 3 3 1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1v7a2 2 0 0 1 -1 1.732v0.768a1.5 1.5 0 0 1 -3 0V19H7v0.5a1.5 1.5 0 0 1 -3 0v-0.768A2 2 0 0 1 3 17v-7a1 1 0 0 1 -1 -1V7a1 1 0 0 1 1 -1 3 3 0 0 1 3 -3h5.022Zm0.596 2h2.764l-1.276 2.553a1 1 0 1 0 1.788 0.894L16.618 5H18a1 1 0 0 1 1 1v5H5V6a1 1 0 0 1 1 -1h3.382L8.106 7.553a1 1 0 0 0 1.788 0.894L11.618 5ZM6 15a1 1 0 0 1 1 -1h1a1 1 0 1 1 0 2H7a1 1 0 0 1 -1 -1Zm9 0a1 1 0 0 1 1 -1h1a1 1 0 1 1 0 2h-1a1 1 0 0 1 -1 -1Z"], "calendar": ["M21 12v7a2 2 0 0 1 -2 2H5a2 2 0 0 1 -2 -2v-7zm-5 -9a1 1 0 0 1 1 1v1h2a2 2 0 0 1 2 2v3H3V7a2 2 0 0 1 2 -2h2V4a1 1 0 0 1 2 0v1h6V4a1 1 0 0 1 1 -1"], "car": ["M15.764 4a3 3 0 0 1 2.683 1.658l1.386 2.771c0.244 -0.1 0.484 -0.208 0.72 -0.324a1 1 0 0 1 0.894 1.79 31.77 31.77 0 0 1 -0.725 0.312l0.961 1.923A3 3 0 0 1 22 13.473V16c0 0.889 -0.386 1.687 -1 2.236V19.5a1.5 1.5 0 0 1 -3 0V19H6v0.5a1.5 1.5 0 0 1 -3 0v-1.264c-0.614 -0.55 -1 -1.348 -1 -2.236v-2.528a3 3 0 0 1 0.317 -1.341l0.953 -1.908c-0.241 -0.102 -0.48 -0.21 -0.715 -0.327a1.01 1.01 0 0 1 -0.45 -1.343 1 1 0 0 1 1.342 -0.448c0.236 0.117 0.477 0.224 0.72 0.324l1.386 -2.77A3 3 0 0 1 8.236 4h7.528ZM7.5 13a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0 -3Zm9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0 -3Zm-0.736 -7H8.236a1 1 0 0 0 -0.832 0.445l-0.062 0.108 -1.27 2.538C7.62 9.555 9.706 10 12 10c2.142 0 4.101 -0.388 5.61 -0.817l0.317 -0.092 -1.269 -2.538a1 1 0 0 0 -0.77 -0.545L15.765 6Z"], "clipboard": ["M7 3v1a2 2 0 0 0 2 2h6a2 2 0 0 0 2 -2V3h1a2 2 0 0 1 2 2v11a6 6 0 0 1 -6 6H6a2 2 0 0 1 -2 -2V5a2 2 0 0 1 2 -2h1Zm5 11H9a1 1 0 1 0 0 2h3a1 1 0 1 0 0 -2Zm3 -4H9a1 1 0 0 0 -0.117 1.993L9 12h6a1 1 0 1 0 0 -2Zm-1 -8a1 1 0 0 1 0.117 1.993L14 4h-4a1 1 0 0 1 -0.117 -1.993L10 2h4Z"], "coin": ["M12 5c2.592 0 4.986 0.465 6.77 1.258 0.89 0.396 1.674 0.893 2.247 1.496 0.53 0.557 0.914 1.243 0.975 2.029L22 10v4c0 0.878 -0.404 1.639 -0.983 2.246 -0.573 0.603 -1.356 1.1 -2.247 1.496C16.986 18.535 14.592 19 12 19c-2.592 0 -4.986 -0.465 -6.77 -1.258 -0.89 -0.396 -1.674 -0.893 -2.247 -1.496 -0.53 -0.557 -0.914 -1.243 -0.975 -2.029L2 14v-4c0 -0.878 0.404 -1.639 0.983 -2.246 0.573 -0.603 1.356 -1.1 2.247 -1.496C7.014 5.465 9.408 5 12 5m8 8.08c-0.375 0.246 -0.79 0.466 -1.23 0.662C16.986 14.535 14.592 15 12 15c-2.592 0 -4.986 -0.465 -6.77 -1.258A8.689 8.689 0 0 1 4 13.08V14c0 0.227 0.1 0.518 0.432 0.868 0.337 0.354 0.872 0.719 1.61 1.047C7.516 16.57 9.622 17 12 17c2.379 0 4.484 -0.43 5.958 -1.085 0.738 -0.328 1.273 -0.693 1.61 -1.047 0.333 -0.35 0.432 -0.641 0.432 -0.868z"], "compass": ["M12 2c5.523 0 10 4.477 10 10s-4.477 10 -10 10S2 17.523 2 12 6.477 2 12 2Zm4.243 5.757c-0.354 -0.353 -4.95 0.707 -6.364 2.122 -1.414 1.414 -2.475 6.01 -2.122 6.364 0.354 0.353 4.95 -0.707 6.364 -2.122 1.415 -1.414 2.475 -6.01 2.122 -6.364ZM12 11a1 1 0 1 1 0 2 1 1 0 0 1 0 -2Z"], "delete-2": ["M14.28 2a2 2 0 0 1 1.897 1.368L16.72 5H20a1 1 0 1 1 0 2l-0.003 0.071 -0.867 12.143A3 3 0 0 1 16.138 22H7.862a3 3 0 0 1 -2.992 -2.786L4.003 7.07A1.01 1.01 0 0 1 4 7a1 1 0 0 1 0 -2h3.28l0.543 -1.632A2 2 0 0 1 9.721 2h4.558ZM9 10a1 1 0 0 0 -0.993 0.883L8 11v6a1 1 0 0 0 1.993 0.117L10 17v-6a1 1 0 0 0 -1 -1Zm6 0a1 1 0 0 0 -1 1v6a1 1 0 1 0 2 0v-6a1 1 0 0 0 -1 -1Zm-0.72 -6H9.72l-0.333 1h5.226l-0.334 -1Z"], "fire": ["m11.514 2.142 -1.26 -0.755 -0.24 1.449C9.632 5.124 8.069 7.25 6.345 8.744 2.97 11.67 2.231 14.85 3.276 17.475c1 2.512 3.538 4.232 6.114 4.519l0.596 0.066c-1.474 -0.901 -2.42 -3.006 -2.09 -4.579 0.326 -1.546 1.438 -2.994 3.574 -4.33l1.077 -0.672 0.402 1.205c0.237 0.712 0.647 1.284 1.064 1.865 0.2 0.28 0.403 0.563 0.589 0.864 0.643 1.045 0.813 2.207 0.398 3.36 -0.378 1.048 -1.001 1.872 -1.86 2.329l0.97 -0.108c2.418 -0.269 4.193 -1.096 5.346 -2.479C20.599 18.144 21 16.379 21 14.5c0 -1.75 -0.719 -3.554 -1.567 -5.055 -0.994 -1.758 -2.291 -3.218 -3.707 -4.633 -0.245 0.49 -0.226 0.688 -0.73 1.475a8.146 8.146 0 0 0 -3.482 -4.145Z"], "flag-1": ["M6 3a2 2 0 0 0 -2 2v16a1 1 0 1 0 2 0v-5h13.804a1.1 1.1 0 0 0 0.89 -1.747L17.236 9.5l3.456 -4.753A1.1 1.1 0 0 0 19.803 3z"], "font": ["M6.39 20.565a1.5 1.5 0 1 1 -2.78 -1.13L9.922 3.9a2.243 2.243 0 0 1 4.156 0l6.312 15.536a1.5 1.5 0 0 1 -2.78 1.13L15.553 15.5H8.447L6.39 20.565ZM9.666 12.5h4.668L12 6.755 9.666 12.5Z"], "grid": ["M9 13a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2H5a2 2 0 0 1 -2 -2v-4a2 2 0 0 1 2 -2h4Zm10 0a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-4a2 2 0 0 1 -2 -2v-4a2 2 0 0 1 2 -2h4ZM9 3a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2H5a2 2 0 0 1 -2 -2V5a2 2 0 0 1 2 -2h4Zm10 0a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-4a2 2 0 0 1 -2 -2V5a2 2 0 0 1 2 -2h4Z"], "map": ["M9 5.054c-0.065 1.642 0 11.973 0 11.973 0.16 0 0.32 0.026 0.474 0.077L15 18.946V6.973a1.5 1.5 0 0 1 -0.474 -0.077L9 5.054Zm-0.474 -1.95a1.5 1.5 0 0 1 0.948 0L15 4.946l5.289 -1.763A1.3 1.3 0 0 1 22 4.416V17.64a1.5 1.5 0 0 1 -1.026 1.423l-5.5 1.833c-0.308 0.103 -0.64 0.103 -0.948 0L9 19.054l-5.289 1.763A1.3 1.3 0 0 1 2 19.584V6.36a1.5 1.5 0 0 1 1.026 -1.423l5.5 -1.833Z"], "map-pin": ["M7 7a5 5 0 1 1 6 4.9V17a1 1 0 1 1 -2 0v-5.1A5.002 5.002 0 0 1 7 7Zm2.489 9.1a1 1 0 0 1 -0.838 1.14c-1.278 0.195 -2.293 0.489 -2.96 0.815 -0.335 0.164 -0.534 0.313 -0.637 0.422a0.685 0.685 0 0 0 -0.021 0.023c0.033 0.039 0.09 0.096 0.19 0.169 0.28 0.207 0.749 0.435 1.418 0.644C7.968 19.728 9.863 20 12 20s4.032 -0.272 5.359 -0.687c0.67 -0.209 1.138 -0.437 1.418 -0.644 0.1 -0.073 0.157 -0.13 0.19 -0.169a0.644 0.644 0 0 0 -0.021 -0.023c-0.103 -0.109 -0.302 -0.258 -0.637 -0.422 -0.667 -0.326 -1.682 -0.62 -2.96 -0.815a1 1 0 1 1 0.301 -1.977c1.388 0.21 2.622 0.547 3.539 0.996 0.457 0.224 0.884 0.5 1.208 0.842 0.33 0.347 0.603 0.82 0.603 1.399 0 0.811 -0.524 1.4 -1.034 1.777 -0.53 0.392 -1.233 0.702 -2.01 0.945 -1.57 0.49 -3.674 0.778 -5.956 0.778 -2.282 0 -4.387 -0.288 -5.955 -0.778 -0.778 -0.243 -1.48 -0.553 -2.01 -0.945C3.524 19.9 3 19.311 3 18.5c0 -0.58 0.273 -1.052 0.603 -1.4 0.325 -0.342 0.751 -0.617 1.208 -0.84 0.917 -0.45 2.152 -0.786 3.538 -0.997a1 1 0 0 1 1.14 0.838Z"], "medal": ["M12 8a7 7 0 1 1 0 14 7 7 0 0 1 0 -14m0 5a2 2 0 1 0 0 4 2 2 0 0 0 0 -4M9.42 2a2 2 0 0 1 1.649 0.868l0.087 0.14 1.735 3.036a8.965 8.965 0 0 0 -6.743 2.118l-0.232 0.206 -2.357 -4.124a1.5 1.5 0 0 1 1.172 -2.239L4.86 2zm9.718 0a1.5 1.5 0 0 1 1.303 2.244l-2.357 4.124a9.001 9.001 0 0 0 -2.883 -1.782l-2.045 -3.578c-0.047 -0.082 -0.099 -0.16 -0.156 -0.234A2 2 0 0 1 14.58 2z"], "moon": ["M13.574 3.138c-0.79 -0.14 -1.432 0.66 -1.097 1.408a6 6 0 0 1 -7.931 7.931c-0.747 -0.335 -1.548 0.307 -1.409 1.097A9 9 0 0 0 21 12c0 -4.434 -3.206 -8.118 -7.426 -8.862Z"], "paint-brush": ["m22.017 3.874 -0.59 1.581a250.264 250.264 0 0 1 -0.732 1.697c-0.678 1.455 -1.612 3.156 -2.727 4.33 -1.066 1.12 -2.674 2.153 -3.962 2.886a4.996 4.996 0 0 1 -1.36 4.557c-2.27 2.27 -4.806 2.27 -6.692 1.71 -1.43 -0.426 -2.606 -1.198 -3.73 -2.148a0.394 0.394 0 0 1 0.027 -0.624l0.5 -0.362c0.672 -0.507 1.325 -1.126 1.49 -1.955 0.115 -0.925 0.18 -1.43 0.197 -1.513 0.138 -0.689 0.43 -1.471 1.138 -2.18a4.996 4.996 0 0 1 4.556 -1.36c0.733 -1.287 1.766 -2.895 2.886 -3.96 1.174 -1.116 2.875 -2.05 4.33 -2.728l1.697 -0.733 1.581 -0.589a1.094 1.094 0 0 1 1.391 1.39ZM11.98 11.293a5.041 5.041 0 0 1 1.227 1.228c0.392 -0.227 0.795 -0.473 1.19 -0.732l-0.03 -0.067a3.312 3.312 0 0 0 -0.66 -0.93 3.354 3.354 0 0 0 -0.817 -0.603l-0.179 -0.086c-0.259 0.395 -0.505 0.798 -0.732 1.19Zm7.442 -6.215c-0.383 0.159 -0.8 0.34 -1.23 0.54 -1.408 0.657 -2.866 1.48 -3.796 2.364a7.63 7.63 0 0 0 -0.47 0.493c0.362 0.2 0.782 0.49 1.195 0.904 0.414 0.413 0.704 0.833 0.904 1.195 0.178 -0.156 0.344 -0.313 0.493 -0.47 0.884 -0.93 1.707 -2.388 2.364 -3.797 0.2 -0.43 0.381 -0.846 0.54 -1.229Z"], "pic": ["M20 3a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2H4a2 2 0 0 1 -2 -2V5a2 2 0 0 1 2 -2h16Zm0 2H4v10.1l4.995 -4.994a1.25 1.25 0 0 1 1.768 0l4.065 4.066 1.238 -1.238a1.25 1.25 0 0 1 1.768 0L20 15.101V5Zm-4.5 2a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0 -3Z"], "presentation-2": ["M2 4a1 1 0 0 1 1 -1h18a1 1 0 1 1 0 2v11a2 2 0 0 1 -2 2h-5.055l2.293 2.293a1 1 0 0 1 -1.414 1.414l-2.828 -2.828 -2.829 2.828a1 1 0 0 1 -1.414 -1.414L10.046 18H5a2 2 0 0 1 -2 -2V5a1 1 0 0 1 -1 -1m14.243 3.172a1 1 0 0 1 1.414 1.414l-4.236 4.236a1.01 1.01 0 0 1 -1.428 0L9.88 10.709l-2.121 2.12a1 1 0 0 1 -1.415 -1.413l2.822 -2.822a1.01 1.01 0 0 1 1.428 0l2.113 2.113z"], "search": ["M10.5 2a8.5 8.5 0 0 1 6.676 13.762l3.652 3.652a1 1 0 0 1 -1.414 1.414l-3.652 -3.652A8.5 8.5 0 1 1 10.5 2Zm0 2a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0 -13Zm0 1a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0 -11Z"], "star": ["M10.92 2.868a1.25 1.25 0 0 1 2.16 0l2.795 4.798 5.428 1.176a1.25 1.25 0 0 1 0.667 2.054l-3.7 4.141 0.56 5.525a1.25 1.25 0 0 1 -1.748 1.27L12 19.592l-5.082 2.24a1.25 1.25 0 0 1 -1.748 -1.27l0.56 -5.525 -3.7 -4.14a1.25 1.25 0 0 1 0.667 -2.055l5.428 -1.176 2.795 -4.798Z"], "steering-wheel": ["M12 2c5.523 0 10 4.477 10 10s-4.477 10 -10 10S2 17.523 2 12 6.477 2 12 2ZM4.205 13.81a8.01 8.01 0 0 0 6.254 6.042c-0.193 -2.625 -1.056 -4.2 -2.146 -5.071 -1.044 -0.835 -2.46 -1.158 -4.108 -0.972Zm11.482 0.97c-1.09 0.873 -1.953 2.447 -2.146 5.072a8.01 8.01 0 0 0 6.254 -6.043c-1.648 -0.186 -3.064 0.137 -4.108 0.972ZM12 4a8.003 8.003 0 0 0 -7.862 6.513l-0.043 0.248 2.21 -0.442c0.582 -0.116 1.135 -0.423 1.753 -0.84l0.477 -0.332C9.332 8.581 10.513 8 12 8c1.388 0 2.509 0.506 3.3 1.034l0.642 0.445c0.54 0.365 1.032 0.645 1.536 0.788l0.217 0.052 2.21 0.442A8.002 8.002 0 0 0 12 4Z"], "table": ["M11 16v5H5a2 2 0 0 1 -1.995 -1.85L3 19v-3h8Zm10 0v3a2 2 0 0 1 -1.85 1.995L19 21h-6v-5h8Zm-10 -6v4H3v-4h8Zm10 0v4h-8v-4h8ZM11 3v5H3V5a2 2 0 0 1 1.85 -1.995L5 3h6Zm8 0a2 2 0 0 1 2 2v3h-8V3h6Z"], "task-2": ["M7.416 3A4.983 4.983 0 0 0 7 5a2 2 0 0 0 2 2h6a2 2 0 0 0 2 -2c0 -0.711 -0.148 -1.388 -0.416 -2H18a2 2 0 0 1 2 2v15a2 2 0 0 1 -2 2H6a2 2 0 0 1 -2 -2V5a2 2 0 0 1 2 -2h1.416ZM12 14H9a1 1 0 1 0 0 2h3a1 1 0 1 0 0 -2Zm3 -4H9a1 1 0 0 0 -0.117 1.993L9 12h6a1 1 0 1 0 0 -2Zm-3 -8c0.889 0 1.687 0.386 2.236 1 0.428 0.478 0.704 1.093 0.755 1.772L15 5H9c0 -0.725 0.257 -1.39 0.685 -1.908L9.764 3c0.55 -0.614 1.348 -1 2.236 -1Z"], "ticket": ["M13 4a1 1 0 0 1 0.993 0.883L14 5a1 1 0 0 0 1.993 0.117L16 5a1 1 0 0 1 1 -1h2a3 3 0 0 1 3 3v10a3 3 0 0 1 -3 3h-2a1 1 0 0 1 -0.993 -0.883L16 19a1 1 0 0 0 -1.993 -0.117L14 19a1 1 0 0 1 -1 1H5a3 3 0 0 1 -3 -3V7a3 3 0 0 1 3 -3zm2 9a1 1 0 0 0 -1 1v1a1 1 0 1 0 2 0v-1a1 1 0 0 0 -1 -1m0 -5a1 1 0 0 0 -0.993 0.883L14 9v1a1 1 0 0 0 1.993 0.117L16 10V9a1 1 0 0 0 -1 -1"], "time": ["M12 2c5.523 0 10 4.477 10 10s-4.477 10 -10 10S2 17.523 2 12 6.477 2 12 2Zm0 4a1 1 0 0 0 -1 1v5a1 1 0 0 0 0.293 0.707l3 3a1 1 0 0 0 1.414 -1.414L13 11.586V7a1 1 0 0 0 -1 -1Z"], "train": ["M21 18a1 1 0 1 1 0 2H2a1 1 0 1 1 0 -2h19ZM12 5c3.224 0 5.942 1.075 7.868 2.589C21.759 9.075 23 11.085 23 13c0 0.842 -0.258 1.56 -0.713 2.14 -0.443 0.566 -1.034 0.95 -1.636 1.214 -1.186 0.518 -2.597 0.646 -3.651 0.646H2.994A1.995 1.995 0 0 1 1 15V7c0 -1.101 0.89 -2 1.998 -2H12ZM7 7H3v3h4V7Zm5 0H9v3h4V7.04c-0.217 -0.017 -0.438 -0.03 -0.662 -0.035L12 7Zm3 0.383V10h4.551a8.216 8.216 0 0 0 -0.919 -0.839c-0.962 -0.756 -2.19 -1.395 -3.632 -1.778Z"], "trophy": ["M16.617 3a2 2 0 0 1 1.985 1.752L18.758 6h0.668a2.29 2.29 0 0 1 2.246 2.74l-0.201 1.005a4.05 4.05 0 0 1 -2.972 3.13 7.184 7.184 0 0 1 -5.5 4.056V19h3a1 1 0 1 1 0 2H8a1 1 0 1 1 0 -2h3v-2.069a7.184 7.184 0 0 1 -5.498 -4.056 4.05 4.05 0 0 1 -2.972 -3.13l-0.201 -1.006A2.29 2.29 0 0 1 4.574 6h0.668l0.156 -1.248A2 2 0 0 1 7.383 3zm2.81 5h-0.42l0.117 0.93c0.05 0.406 0.067 0.808 0.05 1.203 0.13 -0.183 0.23 -0.388 0.294 -0.61l0.042 -0.17 0.2 -1.006a0.29 0.29 0 0 0 -0.217 -0.34zM4.991 8h-0.418a0.29 0.29 0 0 0 -0.285 0.347l0.201 1.005c0.058 0.289 0.174 0.553 0.336 0.78 -0.017 -0.394 0 -0.796 0.05 -1.202z"]};
  // הכלים שבדף הבית (16): מפתח, שם, איך מזהים את הדף
  var TOOLS = [
    ['pach', 'קו פח'], ['gold', 'הקו המוזהב'], ['bug', 'קו באג'], ['next', 'התחנה הבאה'], ['skip', 'הקו המדלג'], ['hist', 'הקו בזמן'],
    ['lc', 'מצגת לשינוי בקו'], ['bus', 'מדד דיוק האוטובוסים'], ['speed', 'איפה האוטובוס נתקע'], ['alerts', 'הקו המודיע'], ['fleet', 'צי הרכבים'],
    ['rail', 'מדד אמינות הרכבת'], ['recep', 'קליטה ברכבת'], ['feeder', 'הקו המזין'], ['fares', 'המחירון'], ['ratzif', 'רציף כפול']];
  var PATHS = [[/^\/line-changes\//, 'lc'], [/^\/line-history\//, 'hist'], [/^\/fleet\//, 'fleet'], [/^\/bus-speed\//, 'speed'], [/^\/bus\//, 'bus'],
    [/^\/alerts\//, 'alerts'], [/^\/rail\/reception\//, 'recep'], [/^\/rail\//, 'rail'], [/^\/feeder\//, 'feeder'], [/^\/fares\//, 'fares'],
    [/^\/ratzif\//, 'ratzif'], [/^\/skip-stops\//, 'skip'], [/^\/next-station\//, 'next']];
  var RANKS = [['נוסע מזדמן', 0, 'ticket'], ['נוסע קבוע', 30, 'map-pin'], ['נהג בהכשרה', 100, 'steering-wheel'], ['סדרן', 250, 'task-2'], ['מתכנן קווים', 500, 'map'], ['מפקח ראשי', 900, 'trophy']];
  var COL = ['#a5643a', '#1c8379', '#1b8549', '#1d4db5', '#5636c0', '#d39300'], LIT = ['#e9bf95', '#63d3c6', '#55d28b', '#6e9ef6', '#ad90f4', '#ffe17a'];
  var HANUKKAH = [['2026-12-04', '2026-12-12'], ['2027-12-24', '2028-01-01']];

  function today(d) { d = d || new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  var S = load();
  S.v = 1; S.done = S.done || {}; S.tools = S.tools || {}; S.days = S.days || []; S.cnt = S.cnt || {}; S.seen = S.seen || {}; S.wk = S.wk || {}; S.first = S.first || today(); S.rank = S.rank || 0;
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* בלי אחסון — לא נשמר */ } }
  function c(k) { return S.cnt[k] || 0; }
  function seen(t) { return Object.keys(S.seen[t] || {}).length; }
  function streak() {   // ימים רצופים עד היום (או עד אתמול)
    var set = {}; S.days.forEach(function (d) { set[d] = 1; });
    var n = 0, d = new Date(); if (!set[today(d)]) d = new Date(d - DAY);
    while (set[today(d)]) { n++; d = new Date(d - DAY); }
    return n;
  }
  function bestMonth() { var m = {}; S.days.forEach(function (d) { var k = d.slice(0, 7); m[k] = (m[k] || 0) + 1; }); return Math.max.apply(null, [0].concat(Object.keys(m).map(function (k) { return m[k]; }))); }
  function inHanukkah(d) { return HANUKKAH.some(function (h) { return d >= h[0] && d <= h[1]; }); }
  function weekId(d) { d = d || new Date(); var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); t.setUTCDate(t.getUTCDate() - t.getUTCDay()); return today(new Date(t.getTime() + t.getTimezoneOffset() * 6e4)); }
  function weekTool() { var w = Math.floor(new Date(weekId() + 'T12:00:00').getTime() / (7 * DAY)); return TOOLS[w % TOOLS.length]; }

  // המשימות: [מזהה, קבוצה, שם, תיאור, נקודות, סמל, צבע, תנאי, [מונה, יעד] להתקדמות]
  var M = [
    ['welcome', 'התחלה', 'ברוך הבא', 'ביקור ראשון באתר', 5, 'flag-1', '#1f9152', function () { return true; }],
    ['signup', 'התחלה', 'נוסע רשום', 'נרשמת לאתר', 20, 'ticket', '#1f5fd1', function () { return c('signup') > 0; }],
    ['dark', 'התחלה', 'לילה טוב', 'עברת למצב כהה', 5, 'moon', '#2d2a6e', function () { return c('dark') > 0; }],
    ['english', 'התחלה', 'Hello', 'השתמשת באתר באנגלית', 10, 'font', '#0f766e', function () { return c('english') > 0; }],
    ['lc1', 'מצגת לשינוי בקו', 'מעצב', 'הורדת מצגת ראשונה', 15, 'presentation-2', '#1f5fd1', function () { return c('lc-pdf') >= 1; }],
    ['lcimg', 'מצגת לשינוי בקו', 'צלם', 'הוספת תמונה למצגת', 15, 'pic', '#e0761f', function () { return c('lc-img') > 0; }],
    ['lcbox', 'מצגת לשינוי בקו', 'כותב', 'הוספת תיבת טקסט', 10, 'font', '#8a4fd1', function () { return c('lc-box') > 0; }],
    ['lchol', 'מצגת לשינוי בקו', 'לו״ז לחג', 'בחרת תאריכים של חג', 20, 'calendar', '#c0392b', function () { return c('lc-hol') > 0; }],
    ['lcsave', 'מצגת לשינוי בקו', 'שומר', 'שמרת לוח באזור האישי', 15, 'clipboard', '#1b7a45', function () { return c('lc-save') >= 1; }],
    ['lcxls', 'מצגת לשינוי בקו', 'אקסלן', 'ייצוא לאקסל', 10, 'table', '#1b7a45', function () { return c('lc-xls') > 0; }],
    ['lcfont', 'מצגת לשינוי בקו', 'גופן אחר', 'בחרת גופן לטקסט', 5, 'paint-brush', '#d6531f', function () { return c('lc-font') > 0; }],
    ['lca4', 'מצגת לשינוי בקו', 'שלטים', 'הכנת שלט A4', 10, 'pic', '#53635d', function () { return c('lc-a4') > 0; }],
    ['lcen', 'מצגת לשינוי בקו', 'In English', 'לוח באנגלית', 15, 'font', '#0f766e', function () { return c('lc-en') > 0; }],
    ['lcpng', 'מצגת לשינוי בקו', 'לווטסאפ', 'הורדת המצגת כתמונות', 15, 'announcement', '#2c6fe0', function () { return c('lc-png') > 0; }],
    ['lc5', 'מצגת לשינוי בקו', 'מפיק', '5 מצגות', 25, 'presentation-2', '#1d4db5', function () { return c('lc-pdf') >= 5; }, ['lc-pdf', 5]],
    ['lc20', 'מצגת לשינוי בקו', 'אולפן', '20 מצגות', 40, 'medal', '#5636c0', function () { return c('lc-pdf') >= 20; }, ['lc-pdf', 20]],
    ['lcsave5', 'מצגת לשינוי בקו', 'ארכיון', '5 לוחות שמורים', 20, 'clipboard', '#13201b', function () { return c('lc-save') >= 5; }, ['lc-save', 5]],
    ['pach1', 'קו פח והקו המוזהב', 'צייד הקווים', 'פתחת קו בקו פח', 15, 'delete-2', '#53635d', function () { return seen('pach') >= 1; }],
    ['pach5', 'קו פח והקו המוזהב', 'חוקר', '5 קווים בקו פח', 15, 'search', '#13201b', function () { return seen('pach') >= 5; }, ['@pach', 5]],
    ['gold1', 'קו פח והקו המוזהב', 'מכרה זהב', 'ביקור בקו המוזהב', 15, 'star', '#d39300', function () { return !!S.tools.gold; }],
    ['hist1', 'היסטוריה, דיוק ואמינות', 'בלש הקווים', 'בדקת קו בכלי הקו בזמן', 15, 'search', '#13201b', function () { return seen('hist') >= 1; }],
    ['hist5', 'היסטוריה, דיוק ואמינות', 'ארכיאולוג', '5 קווים בכלי הקו בזמן', 15, 'time', '#a5643a', function () { return seen('hist') >= 5; }, ['@hist', 5]],
    ['bus1', 'היסטוריה, דיוק ואמינות', 'מדייק', 'מדד הדיוק של קו', 10, 'time', '#1f9152', function () { return seen('bus') >= 1; }],
    ['bus3', 'היסטוריה, דיוק ואמינות', 'מבקר', 'דיוק של 3 קווים', 15, 'task-2', '#0f766e', function () { return seen('bus') >= 3; }, ['@bus', 3]],
    ['bug', 'היסטוריה, דיוק ואמינות', 'באגים', 'ביקור בקו באג', 15, 'search', '#c0392b', function () { return !!S.tools.bug; }],
    ['rail3', 'רכבת', 'נוסע רכבת', '3 תחנות במדד האמינות', 20, 'train', '#2c6fe0', function () { return seen('rail') >= 3; }, ['@rail', 3]],
    ['recep', 'רכבת', 'קליטה', 'קליטה ברכבת', 10, 'announcement', '#5636c0', function () { return !!S.tools.recep; }],
    ['feeder', 'רכבת', 'מזין', 'הקו המזין', 10, 'bus', '#1f9152', function () { return !!S.tools.feeder; }],
    ['ratzif', 'רכבת', 'רציף', 'רציף כפול', 10, 'map', '#53635d', function () { return !!S.tools.ratzif; }],
    ['speed', 'שאר הכלים', 'מחפש פקקים', 'איפה האוטובוס נתקע', 15, 'time', '#e5484d', function () { return !!S.tools.speed; }],
    ['fleet', 'שאר הכלים', 'מנהל צי', 'צי הרכבים', 10, 'bus-2', '#0f766e', function () { return !!S.tools.fleet; }],
    ['fleet3', 'שאר הכלים', 'לוחית', '3 חיפושים בצי הרכבים', 15, 'car', '#13201b', function () { return seen('fleet') >= 3; }, ['@fleet', 3]],
    ['fares', 'שאר הכלים', 'כרטיסן', 'המחירון', 10, 'coin', '#8a4fd1', function () { return !!S.tools.fares; }],
    ['fares3', 'שאר הכלים', 'חשבונאי', '3 חישובים במחירון', 10, 'coin', '#d39300', function () { return seen('fares') >= 3; }, ['@fares', 3]],
    ['alerts', 'שאר הכלים', 'שומע הכל', 'הקו המודיע', 10, 'announcement', '#d6531f', function () { return !!S.tools.alerts; }],
    ['skip', 'שאר הכלים', 'מדלג', 'הקו המדלג', 15, 'steering-wheel', '#2c6fe0', function () { return !!S.tools.skip; }],
    ['next3', 'שאר הכלים', 'תחנה הבאה', '3 חיפושים בכלי התחנה הבאה', 10, 'map-pin', '#1f9152', function () { return seen('next') >= 3; }, ['@next', 3]],
    ['st3', 'התמדה', 'על הגל', '3 ימים ברצף', 15, 'fire', '#ef6c3a', function () { return streak() >= 3; }, ['#streak', 3]],
    ['st7', 'התמדה', 'שבוע מלא', '7 ימים ברצף', 30, 'fire', '#e0761f', function () { return streak() >= 7; }, ['#streak', 7]],
    ['month10', 'התמדה', 'חודש פעיל', '10 ימים בחודש אחד', 40, 'calendar', '#c0392b', function () { return bestMonth() >= 10; }, ['#month', 10]],
    ['veteran', 'התמדה', 'ותיק', 'חצי שנה מהביקור הראשון', 50, 'medal', '#d39300', function () { return (Date.now() - new Date(S.first + 'T00:00:00')) / DAY >= 182; }],
    ['owl', 'התמדה', 'ינשוף לילה', 'ביקור באתר אחרי חצות', 15, 'moon', '#2d2a6e', function () { return c('owl') > 0; }],
    ['all', 'התמדה', 'סייר', 'כל 16 הכלים באתר', 50, 'compass', '#1f9152', function () { return TOOLS.every(function (t) { return S.tools[t[0]]; }); }, ['#tools', 16]],
    ['hanukkah', 'משימות מתחלפות', 'משימת חנוכה', 'מצגת בימי חנוכה', 25, 'flag-1', '#1d4db5', function () { return c('lc-pdf-hanukkah') > 0; }]
  ];
  // ההודעות בדף באנגלית (המצגת לשינוי בקו, "עברית | English") — אותן הודעות באנגלית
  function isEn() { return !!((g.LCUI && g.LCUI.en) || document.documentElement.lang === 'en'); }
  var EN = {
    ranks: ['Occasional rider', 'Regular rider', 'Driver in training', 'Dispatcher', 'Route planner', 'Chief inspector'],
    // שמות הכלים — כמו ב-i18n/common-en.js
    tools: { pach: 'Kav Pach', gold: 'The Golden Line', bug: 'Kav Bug', next: 'Next Stop', skip: 'The Skipping Line', hist: 'Line History',
      lc: 'Line change slides', bus: 'Bus Punctuality Index', speed: 'Where the Bus Gets Stuck', alerts: 'Service Alerts', fleet: 'Bus Fleet',
      rail: 'Rail Reliability Index', recep: 'Train Reception', feeder: 'Feeder Lines', fares: 'Fares', ratzif: 'Double Platform' },
    g: { 'התחלה': 'Getting started', 'מצגת לשינוי בקו': 'Line change slides', 'קו פח והקו המוזהב': 'Kav Pach and The Golden Line',
      'היסטוריה, דיוק ואמינות': 'History, punctuality and reliability', 'רכבת': 'Rail', 'שאר הכלים': 'Other tools', 'התמדה': 'Keeping it up',
      'משימות מתחלפות': 'Seasonal missions' },
    m: {
      welcome: ['Welcome', 'First visit to the site'], signup: ['Registered rider', 'You signed up'], dark: ['Good night', 'You switched to dark mode'],
      english: ['Hello', 'You used the site in English'], lc1: ['Designer', 'First slides downloaded'], lcimg: ['Photographer', 'You added an image to the slides'],
      lcbox: ['Writer', 'You added a text box'], lchol: ['Holiday timetable', 'You chose holiday dates'], lcsave: ['Keeper', 'You saved a board to your account'],
      lcxls: ['Spreadsheet pro', 'Exported to Excel'], lcfont: ['Another font', 'You chose a font for the text'], lca4: ['Signs', 'You made an A4 sign'],
      lcen: ['In English', 'A board in English'], lcpng: ['For WhatsApp', 'You downloaded the slides as images'], lc5: ['Producer', '5 slide decks'],
      lc20: ['Studio', '20 slide decks'], lcsave5: ['Archive', '5 saved boards'], pach1: ['Line hunter', 'You opened a line in Kav Pach'],
      pach5: ['Researcher', '5 lines in Kav Pach'], gold1: ['Gold mine', 'Visit to The Golden Line'], hist1: ['Line detective', 'You checked a line in Line History'],
      hist5: ['Archaeologist', '5 lines in Line History'], bus1: ['On time', 'Punctuality index of a line'], bus3: ['Inspector', 'Punctuality of 3 lines'],
      bug: ['Bugs', 'Visit to Kav Bug'], rail3: ['Train rider', '3 stations in Rail Reliability Index'], recep: ['Reception', 'Train Reception'],
      feeder: ['Feeder', 'Feeder Lines'], ratzif: ['Platform', 'Double Platform'], speed: ['Traffic hunter', 'Where the Bus Gets Stuck'],
      fleet: ['Fleet manager', 'Bus Fleet'], fleet3: ['License plate', '3 searches in Bus Fleet'], fares: ['Ticket clerk', 'Fares'],
      fares3: ['Accountant', '3 calculations in Fares'], alerts: ['Hears it all', 'Service Alerts'], skip: ['Skipper', 'The Skipping Line'],
      next3: ['Next stop', '3 searches in Next Stop'], st3: ['On a roll', '3 days in a row'], st7: ['Full week', '7 days in a row'],
      month10: ['Active month', '10 days in one month'], veteran: ['Veteran', 'Half a year since your first visit'], owl: ['Night owl', 'Visit after midnight'],
      all: ['Explorer', 'All 16 tools on the site'], hanukkah: ['Hanukkah mission', 'Slides during Hanukkah']
    }
  };
  function rankName(i) { return isEn() ? EN.ranks[i] : RANKS[i][0]; }
  /* האתר באנגלית (i18n/i18n.js): השמות של הדרגות, הכלים, המשימות והקבוצות — מכאן, כדי שיתורגמו בכל דף
     (דף הדרגות, האזור האישי). מונח שכבר יש לו תרגום במילון של האתר — נשאר כמו שם */
  (function () {
    var I = g.KBI18N; if (!I || !I.en || !I.add) return;
    var UI = {}, put = function (he, en) { var k = String(he).replace(/[״”“]/g, '"').replace(/׳/g, "'"); if (en && !Object.prototype.hasOwnProperty.call(I.UI, k)) UI[he] = en; };
    RANKS.forEach(function (r, i) { put(r[0], EN.ranks[i]); });
    TOOLS.forEach(function (t) { put(t[1], EN.tools[t[0]]); });
    M.forEach(function (m) { var e = EN.m[m[0]]; if (e) { put(m[2], e[0]); put(m[3], e[1]); } put(m[1], EN.g[m[1]]); });
    I.add({ UI: UI });
  })();
  function prog(m) {
    var p = m[8]; if (!p) return null;
    var v = p[0] === '#streak' ? streak() : p[0] === '#month' ? bestMonth() : p[0] === '#tools' ? Object.keys(S.tools).length : p[0].charAt(0) === '@' ? seen(p[0].slice(1)) : c(p[0]);
    return [Math.min(v, p[1]), p[1]];
  }
  function points() {
    var p = Object.keys(S.tools).length * 10 + S.days.length + Object.keys(S.wk).length * 20;
    M.forEach(function (m) { if (S.done[m[0]]) p += m[4]; });
    return p;
  }
  function rankOf(p) { var r = 0; RANKS.forEach(function (x, i) { if (p >= x[1]) r = i; }); return r; }

  // סמלים ותגים (אותו ציור כמו בדף הדרגות)
  function ic(k, x, y, sz, col) { return '<g transform="translate(' + x + ' ' + y + ') scale(' + (sz / 24) + ')" fill="' + (col || '#fff') + '" fill-rule="evenodd">' + SL[k].map(function (d) { return '<path d="' + d + '"/>'; }).join('') + '</g>'; }
  var BID = 0, HEX = 'M50 5 L89 27.5 V72.5 L50 95 L11 72.5 V27.5 Z', HEX2 = 'M50 14 L81 32 V68 L50 86 L19 68 V32 Z';
  var STAR4 = 'M0 -6 C1 -1 1 -1 6 0 C1 1 1 1 0 6 C-1 1 -1 1 -6 0 C-1 -1 -1 -1 0 -6Z';
  function badge(i, sz, live) {
    var u = 'kbr' + (BID++), col = COL[i];
    return '<svg viewBox="-4 -4 108 116" width="' + sz + '" height="' + Math.round(sz * 1.07) + '" aria-hidden="true" style="overflow:visible"><defs>' +
      '<linearGradient id="' + u + 'e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + LIT[i] + '"/><stop offset="1" stop-color="' + col + '"/></linearGradient>' +
      '<linearGradient id="' + u + 'r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#c9d3ce"/><stop offset="1" stop-color="#7d8a84"/></linearGradient>' +
      '<clipPath id="' + u + 'c"><path d="' + HEX2 + '"/></clipPath>' +
      '<pattern id="' + u + 'p" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="3" height="7" fill="#fff" opacity=".07"/></pattern></defs>' +
      (live ? '<path class="kbr-an kbr-glow" d="' + HEX + '" fill="url(#' + u + 'e)" opacity=".35" transform="translate(-5.4 -5.4) scale(1.12)"/>' : '') +
      (i >= 3 ? '<path d="M30 76 L21 108 L34 100 L42 108 L47 84 Z" fill="' + col + '"/><path d="M70 76 L79 108 L66 100 L58 108 L53 84 Z" fill="' + col + '"/>' : '') +
      '<ellipse cx="50" cy="101" rx="30" ry="4" fill="#000" opacity=".12"/>' +
      '<path d="' + HEX + '" fill="url(#' + u + 'r)"/><path d="' + HEX + '" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="1.5"/>' +
      '<path d="M50 9 L85 29.5" stroke="#fff" stroke-width="2" opacity=".8" stroke-linecap="round"/>' +
      '<path d="' + HEX2 + '" fill="url(#' + u + 'e)"/>' +
      '<g clip-path="url(#' + u + 'c)"><rect width="100" height="100" fill="url(#' + u + 'p)"/>' +
      '<path d="M50 22 L74 36 V64 L50 78 L26 64 V36 Z" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1.2"/>' +
      '<path d="M19 32 L50 14 L81 32 V44 C64 35 36 35 19 44 Z" fill="#fff" opacity=".22"/><path d="M19 68 L50 86 L81 68 V60 C64 70 36 70 19 60 Z" fill="#000" opacity=".12"/>' +
      (live ? '<rect class="kbr-shine" x="30" y="-20" width="16" height="140" fill="#fff" opacity=".45"/>' : '') + '</g>' +
      '<path d="' + HEX2 + '" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.5"/>' +
      ic(RANKS[i][2], 29, 31, 42, '#00000040') + ic(RANKS[i][2], 29, 29, 42) +
      (i === 5 || live ? [[14, 18, 0], [88, 22, .7], [92, 70, 1.4]].map(function (s) { return '<path class="kbr-an kbr-twk" style="animation-delay:' + s[2] + 's" transform="translate(' + s[0] + ' ' + s[1] + ') scale(1.6)" d="' + STAR4 + '" fill="#ffd84a" stroke="#fff" stroke-width=".6"/>'; }).join('') : '') + '</svg>';
  }
  var AN = { fire: 'flick', moon: 'swing', 'bus-2': 'bob', bus: 'bob', train: 'bob', star: 'spinq', search: 'swing', compass: 'spinq', 'flag-1': 'swing', announcement: 'swing', time: 'spinq' };
  function micon(m, done) {
    return '<svg class="kbr-ico" viewBox="-4 -4 68 68" aria-hidden="true" style="overflow:visible">' +
      '<circle cx="30" cy="32" r="27" fill="#000" opacity=".12"/><circle cx="30" cy="30" r="27" fill="' + m[6] + '"/>' +
      '<circle cx="30" cy="30" r="22.5" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.4" stroke-dasharray="2 3"/>' +
      '<path d="M6 25a24 24 0 0 1 48 0c-14-7-34-7-48 0z" fill="#fff" opacity=".2"/><path d="M9 40a24 24 0 0 0 42 0c-12 6-30 6-42 0z" fill="#000" opacity=".12"/>' +
      '<g class="kbr-an ' + (done ? 'kbr-' + (AN[m[5]] || '') : '') + '">' + ic(m[5], 16, 16, 28, '#00000040') + ic(m[5], 15, 14.5, 30) + '</g>' +
      (done ? [[56, 6, 0], [2, 52, 1.1]].map(function (s) { return '<path class="kbr-an kbr-twk" style="animation-delay:' + s[2] + 's" transform="translate(' + s[0] + ' ' + s[1] + ')" d="' + STAR4 + '" fill="' + m[6] + '"/>'; }).join('') : '') + '</svg>';
  }
  var CSS = '.kbr-an{transform-box:fill-box;transform-origin:center}' +
    '@keyframes kbr-shine{0%,60%{transform:translateX(-140px) rotate(25deg)}85%,100%{transform:translateX(140px) rotate(25deg)}}.kbr-shine{animation:kbr-shine 4.5s ease-in-out infinite}' +
    '@keyframes kbr-twk{0%,100%{opacity:0;transform:scale(.4)}50%{opacity:1;transform:scale(1)}}.kbr-twk{animation:kbr-twk 2.2s ease-in-out infinite}' +
    '@keyframes kbr-flick{0%,100%{transform:scale(1,1)}30%{transform:scale(1.04,.96)}60%{transform:scale(.97,1.05)}}.kbr-flick{animation:kbr-flick 1.1s ease-in-out infinite}' +
    '@keyframes kbr-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.6px)}}.kbr-bob{animation:kbr-bob 1.6s ease-in-out infinite}' +
    '@keyframes kbr-swing{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(8deg)}}.kbr-swing{animation:kbr-swing 2.4s ease-in-out infinite}' +
    '@keyframes kbr-spinq{0%,70%{transform:rotate(0)}85%{transform:rotate(-18deg)}100%{transform:rotate(0)}}.kbr-spinq{animation:kbr-spinq 3.2s ease-in-out infinite}' +
    '@keyframes kbr-glow{0%,100%{opacity:.2}50%{opacity:.5}}.kbr-glow{animation:kbr-glow 2.6s ease-in-out infinite}' +
    '.kbr-toast{position:fixed;z-index:99999;left:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));display:flex;align-items:center;gap:12px;background:#13201b;color:#fff;border-radius:18px;padding:9px 16px 9px 10px;box-shadow:0 10px 30px rgba(0,0,0,.28);font:600 14px/1.35 Assistant,Heebo,system-ui,sans-serif;direction:rtl;pointer-events:none;max-width:calc(100vw - 32px);transition:transform .35s ease,opacity .35s ease}' +
    '.kbr-mute{pointer-events:auto;flex:none;margin-inline-start:6px;font:700 13px Assistant,Heebo,system-ui,sans-serif;color:#fff;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.3);border-radius:10px;padding:6px 10px;cursor:pointer}.kbr-mute:hover{background:rgba(255,255,255,.22)}.kbr-mute:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
    '.kbr-toast b{display:block;font:800 16px/1.2 Heebo,system-ui,sans-serif}.kbr-toast span{opacity:.82}.kbr-toast.out{opacity:0;transform:translateY(20px)}' +
    '@media (prefers-reduced-motion:reduce){.kbr-shine,.kbr-twk,.kbr-flick,.kbr-bob,.kbr-swing,.kbr-spinq,.kbr-glow{animation:none!important}.kbr-toast{transition:none}}';
  function css() { if (document.getElementById('kbr-css')) return; var st = document.createElement('style'); st.id = 'kbr-css'; st.textContent = CSS; (document.head || document.documentElement).appendChild(st); }

  var Q = [], showing = false;
  function toast(t, sub, svg) { if (S.mute) return; Q.push([t, sub, svg]); if (!showing) next(); }   // S.mute — הודעות מוסתרות (בדף הדרגות)
  function next() {
    var x = Q.shift(); if (!x || !document.body) { showing = false; return; }
    showing = true; css();
    // ההודעה עצמה לא תופסת לחיצות (pointer-events:none), כדי שלא תסתיר כפתור שמתחתיה — רק הכפתור "להסתיר הודעות"
    var en = isEn(), a = document.createElement('div'); a.className = 'kbr-toast out'; a.setAttribute('role', 'status');
    if (en) { a.dir = 'ltr'; a.style.direction = 'ltr'; a.style.padding = '9px 10px 9px 16px'; }
    a.innerHTML = x[2] + '<div><b></b><span></span></div><button type="button" class="kbr-mute">' + (en ? 'Hide messages' : 'להסתיר הודעות') + '</button>';
    a.querySelector('b').textContent = x[0]; a.querySelector('span').textContent = x[1];
    document.body.appendChild(a);
    var tm, gone = function (ms) { clearTimeout(tm); tm = setTimeout(function () { a.classList.add('out'); setTimeout(function () { a.remove(); next(); }, 400); }, ms); };
    a.querySelector('.kbr-mute').addEventListener('click', function () {
      S.mute = 1; save(); Q.length = 0;
      a.querySelector('b').textContent = en ? 'Messages hidden' : 'ההודעות הוסתרו';
      a.querySelector('span').textContent = en ? 'Points are still counted. To bring them back: the ranks page' : 'הנקודות ממשיכות להיספר. להחזיר: בדף הדרגות';
      this.remove(); gone(2600);
    });
    requestAnimationFrame(function () { requestAnimationFrame(function () { a.classList.remove('out'); }); });
    gone(6000);
  }


  var quiet = !Object.keys(S.done).length;   // הביקור הראשון: בלי הודעה על כל משימה, רק "ברוך הבא"
  function check() {
    var fresh = [];
    var wt = weekTool(), wid = weekId();
    var en = isEn();
    if (S.tools[wt[0]] && S.lastSeen && S.lastSeen[wt[0]] && S.lastSeen[wt[0]] >= wid && !S.wk[wid]) { S.wk[wid] = 1; fresh.push(en ? ['Mission of the week', EN.tools[wt[0]] || wt[1], 20] : ['משימת השבוע', wt[1], 20]); }
    M.forEach(function (m) { if (!S.done[m[0]] && m[7]()) { S.done[m[0]] = Date.now(); var t = en && EN.m[m[0]] || [m[2], m[3]]; fresh.push([t[0], t[1], m[4], m]); } });
    var p = points(), r = rankOf(p), up = r > S.rank;
    S.rank = r; save();
    if (quiet) { quiet = false; if (fresh.length) toast(en ? 'Welcome! You have ' + p + ' points' : 'ברוך הבא! צברת ' + p + ' נקודות', en ? 'Your rank appears at the top of the home page' : 'הדרגה שלך מופיעה בראש דף הבית', badge(r, 50)); return; }
    if (up) toast(en ? 'You reached the rank of ' + rankName(r) + '!' : 'עלית לדרגת ' + RANKS[r][0] + '!',
      r < 5 ? (en ? (RANKS[r + 1][1] - p) + ' more points to ' + rankName(r + 1) : 'עוד ' + (RANKS[r + 1][1] - p) + ' נקודות ל' + RANKS[r + 1][0]) : (en ? 'The highest rank' : 'הדרגה הגבוהה ביותר'), badge(r, 50, true));
    else fresh.slice(0, 2).forEach(function (f) { toast((en ? 'Mission: ' : 'משימה: ') + f[0] + ' · +' + f[2], f[1], f[3] ? micon(f[3], true).replace('class="kbr-ico"', 'class="kbr-ico" width="44" height="44"') : badge(r, 44)); });
    chips();
  }
  function chips() {   // תג הדרגה בדף הבית (ובכל מקום עם data-kbr-chip)
    var els = document.querySelectorAll('[data-kbr-chip]'); if (!els.length) return;
    var p = points(), r = rankOf(p);
    css();
    var en = isEn();
    Array.prototype.forEach.call(els, function (e) { e.innerHTML = badge(r, 26) + '<span>' + rankName(r) + ' · ' + p + '</span>'; e.title = en ? 'My ranks and missions · ' + p + ' points' : 'הדרגות והמשימות שלי · ' + p + ' נקודות'; e.hidden = false; });
  }

  function toolNow() {
    var p = location.pathname, h = ''; try { h = decodeURIComponent(location.hash || ''); } catch (e) { h = location.hash; }
    for (var i = 0; i < PATHS.length; i++) if (PATHS[i][0].test(p)) return PATHS[i][1];
    if (/^#פח/.test(h)) return 'pach';
    if (/^#מוזהב/.test(h)) return 'gold';
    return '';
  }
  function visit() {
    var t = toolNow(), d = today();
    if (S.days.indexOf(d) < 0) { S.days.push(d); if (S.days.length > 400) S.days = S.days.slice(-400); }
    var h = new Date().getHours(); if (h < 3) S.cnt.owl = 1;
    if (document.documentElement.classList.contains('kb-dark')) S.cnt.dark = 1;
    try { if (localStorage.getItem('kb.auth')) S.cnt.signup = 1; } catch (e) { /* בלי אחסון */ }
    if ((g.LCUI && g.LCUI.en) || document.documentElement.lang === 'en') S.cnt.english = 1;
    if (t) {
      S.tools[t] = S.tools[t] || Date.now();
      S.lastSeen = S.lastSeen || {}; S.lastSeen[t] = weekId();
      // מה שנבחר בכלי (קו, תחנה, רכב): כל מצב אחר בכתובת — פעם אחת
      var st = (location.search + '|' + (t === 'pach' || t === 'gold' ? location.hash.replace(/^#[^/]*\/?/, '') : location.hash)).replace(/^\|$/, '');
      if (st && st !== '|') { var o = S.seen[t] = S.seen[t] || {}; if (!o[st] && Object.keys(o).length < 60) o[st] = 1; }
    }
    check();
  }
  function hookNav() {
    ['pushState', 'replaceState'].forEach(function (k) { var f = history[k]; history[k] = function () { var r = f.apply(this, arguments); setTimeout(visit, 0); return r; }; });
    g.addEventListener('hashchange', visit);
    g.addEventListener('kb-theme', function (e) { if (e.detail && e.detail.dark && !S.cnt.dark) { S.cnt.dark = 1; save(); check(); } });
    document.addEventListener('click', function (e) {   // קו באג (אתר נפרד) — לחיצה על הקישור שלו
      var a = e.target.closest && e.target.closest('a[href*="kav-bug"], a[href*="kavbug/"]'); if (a) { S.tools.bug = S.tools.bug || Date.now(); save(); }
    }, true);
  }

  g.KBRanks = {
    TOOLS: TOOLS, RANKS: RANKS, MISSIONS: M, badge: badge, micon: micon, css: css, points: points, rankOf: rankOf, prog: prog,
    state: function () { return S; }, chips: chips, icon: ic, weekId: weekId, hanukkahSoon: function () { var d = new Date(), a = today(new Date(d - 14 * DAY)), b = today(new Date(+d + 14 * DAY)); return HANUKKAH.some(function (h) { return b >= h[0] && a <= h[1]; }); }, weekTool: weekTool, streak: streak,
    // פעולה בכלי: מונה (ובמצגת בימי חנוכה — גם משימת חנוכה)
    hit: function (k, n) { S.cnt[k] = (S.cnt[k] || 0) + (n || 1); if (k === 'lc-pdf' && inHanukkah(today())) S.cnt['lc-pdf-hanukkah'] = 1; save(); check(); },
    mute: function (on) { if (on) S.mute = 1; else delete S.mute; save(); },
    reset: function () { S = { v: 1, done: {}, tools: {}, days: [], cnt: {}, seen: {}, wk: {}, first: today(), rank: 0, mute: S.mute }; save(); }
  };
  function start() { hookNav(); visit(); chips(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
