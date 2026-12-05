export default function Clouds() {
  return (
    <svg className="top-clouds" viewBox="0 0 1440 230" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="cloud-distant" x2=".18" y2="1">
          <stop stopColor="#a1b6d9" />
          <stop offset=".57" stopColor="#677fa9" />
          <stop offset="1" stopColor="#3b537c" stopOpacity=".65" />
        </linearGradient>
        <linearGradient id="cloud-body" x2=".22" y2="1">
          <stop stopColor="#e0e9fc" />
          <stop offset=".4" stopColor="#b2c4e3" />
          <stop offset=".76" stopColor="#7a94bd" />
          <stop offset="1" stopColor="#536f9c" />
        </linearGradient>
        <radialGradient id="cloud-lit" cx=".38" cy=".2" r=".78">
          <stop stopColor="#f8f1fb" stopOpacity=".87" />
          <stop offset=".48" stopColor="#dae6fc" stopOpacity=".48" />
          <stop offset="1" stopColor="#c8d9f4" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cloud-edge" x2=".1" y2="1">
          <stop stopColor="#faf1f4" stopOpacity=".6" />
          <stop offset="1" stopColor="#b9ccf1" stopOpacity="0" />
        </linearGradient>
      </defs>

      <g fill="url(#cloud-distant)">
        <path d="M-82 112 Q-28 91 14 97 C35 68 74 71 98 87 C110 46 152 39 180 61 C207 54 233 68 245 87 C270 78 315 91 329 107 C351 109 360 118 337 127 C302 141 231 139 196 143 C103 152 -30 146 -82 123 Z" />
        <path d="M320 109 Q354 91 394 96 C412 68 445 62 474 78 C491 48 534 42 562 65 C591 55 613 73 622 93 C648 90 688 101 696 117 C712 123 685 132 665 134 C581 142 473 138 395 135 Q332 133 320 109 Z" />
        <path d="M712 142 C743 123 797 128 818 118 C828 94 856 87 882 102 C912 77 950 89 964 116 C987 106 1015 114 1027 130 C1076 126 1103 145 1084 154 C1057 172 1004 166 974 174 C880 178 743 169 712 155 Z" opacity=".8" />
        <path d="M1110 93 C1143 82 1163 84 1192 93 C1201 73 1224 65 1247 73 C1257 41 1295 31 1324 54 C1361 47 1386 64 1395 83 C1437 68 1482 82 1518 100 L1518 122 Q1421 141 1322 129 C1248 135 1164 128 1123 115 Q1092 104 1110 93 Z" />
      </g>

      <g fill="url(#cloud-body)" stroke="url(#cloud-edge)" strokeWidth="1.3">
        <path d="M-61 151 C-37 134 5 122 40 128 C51 111 74 102 97 107 C112 79 143 67 173 73 C194 74 214 89 222 107 C250 92 288 102 299 122 C327 119 361 130 365 146 C398 155 393 169 360 176 C322 184 290 179 250 186 C211 197 145 193 106 183 C61 180 -19 192 -61 169 Z" />
        <path d="M505 157 C530 142 568 137 604 142 C614 117 641 102 670 112 C677 82 717 63 748 82 C768 91 778 108 779 127 C814 109 852 126 860 145 C891 138 934 153 932 167 C931 178 890 184 868 183 C824 194 788 183 757 192 C714 202 653 196 617 186 C579 187 518 182 502 173 Q491 166 505 157 Z" />
        <path d="M1013 158 Q1041 142 1081 143 C1097 119 1121 115 1148 126 C1161 105 1186 95 1210 103 C1222 70 1267 59 1291 82 C1310 95 1316 111 1317 127 C1347 113 1371 120 1384 135 C1415 126 1455 141 1502 151 L1502 180 C1444 182 1414 193 1365 185 C1315 199 1258 193 1222 186 C1178 192 1128 178 1089 184 C1061 181 1015 184 1006 169 Q1001 162 1013 158 Z" />
      </g>

      <g fill="url(#cloud-lit)">
        <path d="M85 130 Q95 111 114 111 Q125 85 153 83 Q193 76 213 115 Q239 101 263 111 Q289 119 287 140 Q243 151 214 142 Q175 157 141 142 Q110 151 85 130 Z" />
        <path d="M609 153 Q625 121 664 124 Q673 101 693 91 Q733 71 760 104 Q772 118 772 138 Q808 119 838 135 Q857 147 834 156 Q794 167 768 156 Q735 172 694 157 Q648 170 609 153 Z" />
        <path d="M1150 146 Q1170 111 1213 113 Q1226 84 1253 81 Q1280 76 1298 103 Q1310 120 1305 136 Q1339 119 1367 134 Q1391 156 1351 158 Q1320 169 1298 154 Q1252 170 1212 155 Q1178 168 1150 146 Z" />
      </g>
    </svg>
  );
}
