export type CountryId = 'vn' | 'kr' | 'jp' | 'us' | 'cn';

export type Tile =
  | { kind: 'go' | 'chance' | 'chest' | 'jail' | 'free' | 'gotojail'; name: string; zone: number }
  | { kind: 'tax'; amount: number; name: string; zone: number }
  | { kind: 'lot' | 'station' | 'utility'; group: number; price: number; name: string; zone: number };

export type ZoneTheme = {
  id: number;
  name: string;
  sub: string;
  ground: [string, string, string, string];
  road: [string, string, string, string];
  band: [string, string, string];
  roof: [string, string, string];
  wall: [string, string, string];
};

export type PropKind =
  | 'pine'
  | 'palm'
  | 'sakura'
  | 'maple'
  | 'bamboo'
  | 'cactus'
  | 'hut'
  | 'pagodaBridge'
  | 'tower'
  | 'boat'
  | 'torii'
  | 'fuji'
  | 'tokyoTower'
  | 'hanok'
  | 'namsanTower'
  | 'dolHareubang'
  | 'liberty'
  | 'canyonMesa'
  | 'goldenBridge'
  | 'pagoda5'
  | 'greatWall'
  | 'pearlTower';

export type CountryPack = {
  id: CountryId;
  name: string;
  tagline: string;
  flag: [string, string, string];
  water: [string, string, string, string];
  shore: [string, string, string, string];
  centerProp: PropKind;
  zoneLandmarks: [PropKind, PropKind, PropKind, PropKind];
  zoneFlora: [PropKind, PropKind, PropKind, PropKind];
  zones: [ZoneTheme, ZoneTheme, ZoneTheme, ZoneTheme];
  corners: [string, string, string, string]; // [go, jail, free, gotojail]
  stations: string[];
  utilities: [string, string, string, string];
  taxes: [string, string];
  placesByZone: [string[], string[], string[], string[]];
};

export const COUNTRIES: Record<CountryId, CountryPack> = {
  vn: {
    id: 'vn',
    name: 'Việt Nam',
    tagline: 'Miền Tây · Hội An · Đà Lạt · Sài Gòn',
    flag: ['#da251d', '#ffcd00', '#da251d'],
    water: ['#193d5e', '#22537d', '#2e6c9e', '#488cc2'],
    shore: ['#7d6c4e', '#998562', '#b59f78', '#cfb991'],
    centerProp: 'boat',
    zoneLandmarks: ['hut', 'pagodaBridge', 'hanok', 'tower'],
    zoneFlora: ['palm', 'bamboo', 'pine', 'palm'],
    corners: ['Xuất Phát', 'Trại Giam', 'Đồi Thông Nghỉ Chân', 'Vào Tù'],
    stations: ['Phà Mỹ Thuận', 'Ga Đà Nẵng', 'Ga Cổ Đà Lạt', 'Ga Sài Gòn', 'Cảng Hải Phòng', 'Sân Bay Nội Bài', 'Bến Ninh Kiều', 'Ga Huế'],
    utilities: ['Điện Lực Miền Trung', 'Thủy Điện Đa Nhim', 'Nhà Máy Nước Thủ Đức', 'Điện Gió Bạc Liêu'],
    taxes: ['Thuế Mùa Vụ', 'Thuế Xa Xỉ'],
    zones: [
      {
        id: 0,
        name: 'Miền Tây',
        sub: 'Làng quê lúa nước',
        ground: ['#274522', '#375e2d', '#4c7c38', '#689c46'],
        road: ['#6b533b', '#83674a', '#9c7e5c', '#b59772'],
        band: ['#4c7c38', '#ffd23f', '#689c46'],
        roof: ['#8c5b32', '#a8703e', '#c4874d'],
        wall: ['#d9ceb8', '#ebe1cc', '#f5eedc'],
      },
      {
        id: 1,
        name: 'Hội An',
        sub: 'Phố cổ đèn lồng',
        ground: ['#573f26', '#735432', '#916c40', '#b08650'],
        road: ['#56514d', '#6e6862', '#878079', '#a39b92'],
        band: ['#d94e34', '#f2b705', '#d94e34'],
        roof: ['#5c3224', '#75402e', '#8f503b'],
        wall: ['#d49b35', '#e8b048', '#f5c45f'],
      },
      {
        id: 2,
        name: 'Đà Lạt',
        sub: 'Cao nguyên sương thông',
        ground: ['#1e3837', '#2a4d4b', '#396661', '#4d827a'],
        road: ['#5e3829', '#784835', '#945b44', '#b07158'],
        band: ['#2b504e', '#88c9bf', '#4e857d'],
        roof: ['#35495e', '#455f7a', '#597899'],
        wall: ['#cfc7ba', '#e3dcd0', '#f2ece1'],
      },
      {
        id: 3,
        name: 'Sài Gòn',
        sub: 'Đại lộ cao tầng',
        ground: ['#282d3a', '#373e4f', '#495268', '#5f6a82'],
        road: ['#4a4f5c', '#626878', '#7c8396', '#98a0b5'],
        band: ['#ff5a1f', '#ffd23f', '#2f6fed'],
        roof: ['#2e384d', '#3e4c69', '#53658a'],
        wall: ['#8ea4bd', '#aac1db', '#c7dcf5'],
      },
    ],
    placesByZone: [
      [
        'Chợ Nổi Cái Răng', 'Bến Ninh Kiều', 'Đầm Sen Đồng Tháp', 'Rừng Tràm Trà Sư', 'Núi Sam Châu Đốc',
        'Cồn Phụng Bến Tre', 'Mũi Cà Mau', 'Đảo Phú Quốc', 'Vườn Quýt Lai Vung', 'Chợ Nổi Ngã Bảy',
        'Làng Hoa Sa Đéc', 'Cánh Đồng Tà Pạ', 'Bến Tre Dừa Xanh', 'Rạch Giá Kiên Giang',
      ],
      [
        'Làng Gốm Thanh Hà', 'Rừng Dừa Bảy Mẫu', 'Biển Cửa Đại', 'Phố Đèn Lồng', 'Bến Hoài Giang', 'Chùa Cầu Hội An',
        'Đại Nội Huế', 'Cầu Vàng Bà Nà', 'Bán Đảo Sơn Trà', 'Đèo Hải Vân', 'Thánh Địa Mỹ Sơn',
        'Biển Mỹ Khê', 'Phố Cổ Bao Vinh', 'Cù Lao Chàm',
      ],
      [
        'Đồi Chè Cầu Đất', 'Hồ Tuyền Lâm', 'Thung Lũng Tình Yêu', 'Chợ Đêm Đà Lạt', 'Hồ Xuân Hương', 'Đỉnh Langbiang',
        'Thác Datanla', 'Đồi Cỏ Hồng', 'Làng Cù Lần', 'Rừng Thông Măng Đen', 'Biển Hồ Pleiku',
        'Đèo Prenn', 'Thiền Viện Trúc Lâm', 'Nhà Thờ Con Gà',
      ],
      [
        'Chợ Bến Thành', 'Bến Bạch Đằng', 'Phố Nguyễn Huệ', 'Dinh Độc Lập', 'Thủ Thiêm Skyline',
        'Nhà Thờ Đức Bà', 'Bưu Điện Thành Phố', 'Hồ Con Rùa', 'Đại Lộ Lê Lợi', 'Phú Mỹ Hưng',
        'Thảo Điền Riverside', ' Chợ Lớn Bình Tây', 'Tân Định Hồng', 'Bến Nhà Rồng',
      ],
    ],
  },

  kr: {
    id: 'kr',
    name: 'Hàn Quốc',
    tagline: 'Jeju · Gyeongju · Gangwon · Seoul',
    flag: ['#f3f0e6', '#cd2e3a', '#0047a0'],
    water: ['#163b5c', '#205580', '#3172a3', '#5397c9'],
    shore: ['#4a4b54', '#636570', '#80828f', '#9ea1b0'],
    centerProp: 'hanok',
    zoneLandmarks: ['dolHareubang', 'hanok', 'hanok', 'namsanTower'],
    zoneFlora: ['palm', 'maple', 'pine', 'sakura'],
    corners: ['Xuất Phát Incheon', 'Đồn Cảnh Sát', 'Công Viên Hangang', 'Vào Trại Giam'],
    stations: ['Ga Seoul KTX', 'Ga Busan', 'Sân Bay Incheon', 'Tàu Điện Gangnam', 'Cảng Incheon', 'Ga Daejeon', 'Ga Gyeongju', 'Phà Đảo Jeju'],
    utilities: ['Tập Đoàn Điện KEPCO', 'Mạng 5G Pangyo', 'Thủy Điện Chungju', 'Năng Lượng Gió Jeju'],
    taxes: ['Thuế Tài Sản', 'Thuế Tập Đoàn'],
    zones: [
      {
        id: 0,
        name: 'Đảo Jeju',
        sub: 'Đá núi lửa & hoa cải vàng',
        ground: ['#2c4728', '#3e6336', '#588542', '#82ab48'],
        road: ['#3b3c45', '#4f515c', '#686a78', '#858899'],
        band: ['#ffd23f', '#588542', '#3b3c45'],
        roof: ['#363a45', '#494f5e', '#5e6678'],
        wall: ['#cfc9be', '#e3ddd1', '#f2ede4'],
      },
      {
        id: 1,
        name: 'Bukchon & Gyeongju',
        sub: 'Làng cổ mái ngói Hanok',
        ground: ['#4a382b', '#634b39', '#7d5f49', '#9c785c'],
        road: ['#595653', '#706c68', '#8a8580', '#a6a09a'],
        band: ['#cd2e3a', '#e8d8c3', '#2e4359'],
        roof: ['#232b38', '#313d4f', '#43536b'],
        wall: ['#cbbca8', '#e0d1bc', '#f0e3cf'],
      },
      {
        id: 2,
        name: 'Gangwon & Seorak',
        sub: 'Rừng phong đỏ mùa thu',
        ground: ['#4d2822', '#6b362b', '#8c4735', '#ad5d42'],
        road: ['#5c4b43', '#756056', '#8f776b', '#ab9082'],
        band: ['#d9462f', '#f29f05', '#6b362b'],
        roof: ['#3d2f2a', '#54413a', '#6e564d'],
        wall: ['#d4c8bc', '#e6dbd0', '#f5ece1'],
      },
      {
        id: 3,
        name: 'Seoul Metropolis',
        sub: 'Tháp Namsan & ánh đèn Gangnam',
        ground: ['#222536', '#2f344d', '#404769', '#565f8a'],
        road: ['#414659', '#575d75', '#717894', '#8e96b5'],
        band: ['#ff4da6', '#63b3ff', '#2f344d'],
        roof: ['#2a3552', '#3b4a73', '#506499'],
        wall: ['#9ab0d1', '#b5ccf0', '#d4e4ff'],
      },
    ],
    placesByZone: [
      [
        'Đỉnh Seongsan Ilchulbong', 'Đảo Udo', 'Thác Cheonjiyeon', 'Rừng Quýt Seogwipo', 'Đỉnh Hallasan',
        'Bãi Biển Hyeopjae', 'Làng Dân Gian Seongeup', 'Đường Hoa Cải Noksan', 'Hang Manjanggul', 'Vách Đá Jusangjeolli',
        'Đồi Trà Osulloc', 'Bờ Biển Aewol', 'Đảo Nami', 'Vịnh Suncheon',
      ],
      [
        'Làng Cổ Bukchon Hanok', 'Cung Gyeongbokgung', 'Đài Cheomseongdae', 'Phố Cổ Insadong', 'Đền Bulguksa',
        'Làng Jeonju Hanok', 'Thành Hwaseong Suwon', 'Cung Changdeokgung', 'Hồ Anapji', 'Làng Hahoe Andong',
        'Chợ Truyền Thống Gwangjang', 'Suối Cheonggyecheon', 'Làng Cổ Eunpyeong', 'Cổng Sungnyemun',
      ],
      [
        'Núi Seoraksan', 'Đảo Tuyết Pyeongchang', 'Bờ Biển Gangneung', 'Thung Lũng Naejangsan', 'Đỉnh Jirisan',
        'Rừng Bạch Dương Inje', 'Hồ Chuncheon', 'Cảng Sokcho', 'Đèo Daegwallyeong', 'Suối Nước Nóng Onyang',
        'Vườn Quốc Gia Odaesan', 'Bãi Biển Gyeongpo', 'Làng Tuyết Yongpyong', 'Đồi Cừu Samyang',
      ],
      [
        'Phố Myeongdong', 'Quảng Trường Hongdae', 'Khu Itaewon', 'Tháp Namsan Seoul', 'Đại Lộ Gangnam',
        'Tháp Lotte World', ' Khu Công Nghệ Pangyo', 'Đảo Tài Chính Yeouido', 'Phố Thời Trang Apgujeong', 'Khu Dongdaemun DDP',
        'Cầu Banpo Cầu Vồng', 'Thư Viện Starfield COEX', ' cảng Haeundae Busan', 'Cầu Gwangan Busan',
      ],
    ],
  },

  jp: {
    id: 'jp',
    name: 'Nhật Bản',
    tagline: 'Okinawa · Kyoto · Phú Sĩ · Tokyo',
    flag: ['#f3f0e6', '#bc002d', '#f3f0e6'],
    water: ['#163f59', '#1f577a', '#2d739e', '#4b95c2'],
    shore: ['#8a7c65', '#a6967c', '#c2b093', '#decba9'],
    centerProp: 'torii',
    zoneLandmarks: ['hut', 'torii', 'fuji', 'tokyoTower'],
    zoneFlora: ['palm', 'sakura', 'pine', 'sakura'],
    corners: ['Ga Xuất Phát Tokyo', 'Đồn Koban', 'Suối Nước Nóng Onsen', 'Vào Trại Giam'],
    stations: ['Tàu Shinkansen Nozomi', 'Ga Kyoto', 'Ga Shinjuku', 'Sân Bay Haneda', 'Ga Osaka Umeda', 'Ga Sapporo', 'Ga Kanazawa', 'Phà Miyajima'],
    utilities: ['Điện Lực TEPCO', 'Tập Đoàn Đường Sắt JR', 'Nhà Máy Nước Biwa', 'Viễn Thông NTT'],
    taxes: ['Thuế Tiêu Dùng', 'Thuế Đô Thị'],
    zones: [
      {
        id: 0,
        name: 'Okinawa & Kyushu',
        sub: 'Đảo ngọc & suối khoáng',
        ground: ['#214d43', '#2e695b', '#418a76', '#5cad94'],
        road: ['#736755', '#8c7e69', '#a6967e', '#c2b095'],
        band: ['#418a76', '#ffd23f', '#e05a47'],
        roof: ['#a63a24', '#c4472d', '#e0573a'],
        wall: ['#dfd8c8', '#efe8d8', '#faf3e3'],
      },
      {
        id: 1,
        name: 'Cố Đô Kyoto',
        sub: 'Cổng Torii đỏ & hoa Sakura',
        ground: ['#4a343b', '#664752', '#875e6d', '#ad7b8e'],
        road: ['#59524f', '#736a66', '#8f847f', '#aba09a'],
        band: ['#d93829', '#ffb7c5', '#2b2628'],
        roof: ['#2b2628', '#3d3639', '#52494d'],
        wall: ['#d9ccb8', '#ede0cc', '#faf0de'],
      },
      {
        id: 2,
        name: 'Phú Sĩ & Hokkaido',
        sub: 'Đỉnh tuyết trắng & thông xanh',
        ground: ['#273b4a', '#365166', '#4a6d87', '#6a92b0'],
        road: ['#575c66', '#707682', '#8b92a1', '#a8b0c2'],
        band: ['#f3f0e6', '#4a6d87', '#273b4a'],
        roof: ['#2e3f52', '#3f5670', '#537091'],
        wall: ['#d5dde6', '#e6eef7', '#f5faff'],
      },
      {
        id: 3,
        name: 'Tokyo Metropolis',
        sub: 'Shibuya, Akihabara & Tokyo Tower',
        ground: ['#222430', '#303345', '#42475e', '#585f7d'],
        road: ['#3d414f', '#54596b', '#6e758c', '#8b93b0'],
        band: ['#bc002d', '#f3f0e6', '#ff5a1f'],
        roof: ['#992424', '#bd2f2f', '#e03e3e'],
        wall: ['#9ba8bd', '#b7c6de', '#d5e4fc'],
      },
    ],
    placesByZone: [
      [
        'Thành Shuri Okinawa', 'Đảo Ishigaki', 'Suối Khoáng Beppu', 'Thành Kumamoto', 'Vịnh Kabira',
        'Cảng Nagasaki', 'Núi Lửa Aso', 'Phố Fukuoka Hakata', 'Đảo Yakushima', 'Hẻm Núi Takachiho',
        'Bãi Biển Miyako', 'Khu Phố Kokusai', 'Đảo Amami', 'Kagoshima Sakurajima',
      ],
      [
        'Rừng Trúc Arashiyama', 'Đền Fushimi Inari', 'Chùa Vàng Kinkaku-ji', 'Phố Cổ Gion', 'Chùa Kiyomizu-dera',
        'Công Viên Nara', 'Lâu Đài Himeji', 'Phố Dotonbori Osaka', 'Lâu Đài Osaka', 'Đền Nổi Miyajima',
        'Vườn Kenroku-en', 'Làng Cổ Shirakawa-go', 'Phố Trà Higashi', 'Triết Học Đạo Kyoto',
      ],
      [
        'Hồ Kawaguchiko', 'Đỉnh Núi Phú Sĩ', 'Thung Lũng Hakone', 'Cánh Đồng Hoa Furano', 'Kênh Đào Otaru',
        'Công Viên Odori Sapporo', 'Hồ Toya', 'Suối Tuyết Noboribetsu', 'Dãy Alps Kamikochi', 'Lâu Đài Matsumoto',
        'Làng Tuyết Niseko', 'Hồ Ashi', 'Bán Đảo Shiretoko', 'Phố Cổ Takayama',
      ],
      [
        'Giao Lộ Shibuya', 'Phố Điện Tử Akihabara', 'Chợ Cá Toyosu', 'Tháp Tokyo Tower', 'Đại Lộ Ginza',
        'Đền Senso-ji Asakusa', 'Khu Shinjuku Kabuki', 'Đảo Nhân Tạo Odaiba', 'Đồi Roppongi Hills', 'Tháp Tokyo Skytree',
        'Công Viên Ueno', 'Phố Harajuku', 'Cảng Yokohama Minato', 'Hoàng Cung Chiyoda',
      ],
    ],
  },

  us: {
    id: 'us',
    name: 'Mỹ',
    tagline: 'Route 66 · California · Rockies · New York',
    flag: ['#0a3161', '#f3f0e6', '#b31942'],
    water: ['#14385c', '#1c4f80', '#296ba6', '#468ecc'],
    shore: ['#8c7355', '#a88b68', '#c4a47c', '#dec096'],
    centerProp: 'liberty',
    zoneLandmarks: ['canyonMesa', 'goldenBridge', 'canyonMesa', 'liberty'],
    zoneFlora: ['cactus', 'palm', 'pine', 'maple'],
    corners: ['Xuất Phát Wall St.', 'Nhà Tù Alcatraz', 'Công Viên Yellowstone', 'Vào Tù Liên Bang'],
    stations: ['Ga Grand Central', 'Sân Bay JFK', 'Tàu Cáp San Francisco', 'Tàu Ngầm Manhattan', 'Ga Union Chicago', 'Sân Bay LAX', 'Cảng Miami', 'Tàu Đặc Tốc Amtrak'],
    utilities: ['Thủy Điện Hoover Dam', 'Lưới Điện Con Edison', 'Năng Lượng Mặt Trời Nevada', 'Viễn Thông Silicon'],
    taxes: ['Thuế Liên Bang', 'Thuế Phố Wall'],
    zones: [
      {
        id: 0,
        name: 'Arizona & Route 66',
        sub: 'Hẻm núi đỏ & xương rồng sa mạc',
        ground: ['#61321f', '#804329', '#a35736', '#c76f46'],
        road: ['#524842', '#6b5e56', '#87776d', '#a39186'],
        band: ['#c76f46', '#ffd23f', '#4c7c38'],
        roof: ['#733a24', '#8f492e', '#ad5a39'],
        wall: ['#d9bfa3', '#ebd1b5', '#f7e1c8'],
      },
      {
        id: 1,
        name: 'California & Miami',
        sub: 'Bờ biển nắng vàng & cầu Cổng Vàng',
        ground: ['#244a42', '#33665b', '#478778', '#63ab99'],
        road: ['#595b66', '#727582', '#8d91a1', '#aab0c2'],
        band: ['#ff5a1f', '#ffd23f', '#478778'],
        roof: ['#a83b28', '#c74730', '#e3563d'],
        wall: ['#e3ded1', '#f2ede1', '#fcf9f0'],
      },
      {
        id: 2,
        name: 'Rockies & Northwest',
        sub: 'Rừng tùng khổng lồ & đỉnh tuyết',
        ground: ['#1e382d', '#2a4f40', '#3a6b57', '#4f8c73'],
        road: ['#4f4c49', '#696561', '#85807b', '#a39d96'],
        band: ['#2a4f40', '#cfd9d3', '#5e402a'],
        roof: ['#384654', '#4b5e70', '#60788f'],
        wall: ['#c7baaa', '#dbcebd', '#ede1d1'],
      },
      {
        id: 3,
        name: 'New York & Manhattan',
        sub: 'Tượng Nữ Thần Tự Do & cao ốc',
        ground: ['#232733', '#313747', '#434b61', '#596480'],
        road: ['#3d404a', '#545866', '#6f7485', '#8c92a6'],
        band: ['#0a3161', '#f3f0e6', '#b31942'],
        roof: ['#2e3747', '#404c63', '#556582'],
        wall: ['#9aa6b8', '#b5c3d9', '#d2e1f7'],
      },
    ],
    placesByZone: [
      [
        'Grand Canyon', 'Thung Lũng Monument', 'Đá Đỏ Sedona', 'Thị Trấn Route 66', 'Đại Lộ Las Vegas',
        'Khu Phố Cổ Santa Fe', 'Hẻm Núi Antelope', 'Vườn Xương Rồng Saguaro', 'Đập Hoover', 'Sa Mạc Mojave',
        'Alamo San Antonio', 'Austin Nhạc Sống', 'Phố Cổ Albuquerque', 'Hồ Powell',
      ],
      [
        'Bãi Biển Santa Monica', 'Đồi Beverly Hills', 'Cầu Golden Gate', 'Thung Lũng Silicon', 'Bãi Biển Miami South',
        'Đại Lộ Hollywood', 'Vịnh San Diego', 'Đảo Key West', 'Thung Lũng Rượu Napa', 'Bờ Biển Big Sur',
        'Bến Ngư Phủ Fisherman', 'Mũi Canaveral', 'Bãi Biển Malibu', 'Phố Bourbon New Orleans',
      ],
      [
        'Thác Yosemite', 'Đỉnh Núi Rainier', 'Tháp Space Needle Seattle', 'Khu Trượt Tuyết Aspen', 'Rừng Tùng Redwood',
        'Hồ Tahoe', 'Vườn Quốc Gia Glacier', 'Cảng Portland', 'Hồ Miệng Núi Crater', 'Dãy Grand Teton',
        'Thành Phố Denver Mile', ' Thác Niagara', 'Hồ Michigan Chicago', 'Đảo Mackinac',
      ],
      [
        'Quảng Trường Times Square', 'Công Viên Central Park', 'Đại Lộ Năm Fifth Ave', 'Phố Tài Chính Wall Street', 'Tòa Empire State',
        'Cầu Brooklyn', 'Sân Khấu Broadway', 'Khu Nghệ Thuật SoHo', 'Đảo Tự Do Liberty', 'Nhà Trắng Capitol',
        'Đại Lộ Michigan Chicago', 'Cảng Boston Harbor', 'Trung Tâm Rockefeller', 'Bến Cảng Chelsea',
      ],
    ],
  },

  cn: {
    id: 'cn',
    name: 'Trung Quốc',
    tagline: 'Giang Nam · Bắc Kinh · Tứ Xuyên · Thượng Hải',
    flag: ['#de2910', '#ffde00', '#de2910'],
    water: ['#1a454d', '#245e69', '#327b87', '#4d9eab'],
    shore: ['#7a7263', '#968c7a', '#b3a792', '#cfc2ab'],
    centerProp: 'pagoda5',
    zoneLandmarks: ['pagodaBridge', 'greatWall', 'pagoda5', 'pearlTower'],
    zoneFlora: ['bamboo', 'maple', 'bamboo', 'sakura'],
    corners: ['Xuất Phát Bến Thượng Hải', 'Phủ Khai Phong', 'Tây Hồ Nghỉ Chân', 'Vào Thiên Lao'],
    stations: ['Tàu Cao Tốc Phúc Hưng', 'Ga Bắc Kinh Nam', 'Ga Hồng Kiều Thượng Hải', 'Sân Bay Đại Hưng', 'Ga Quảng Châu', 'Ga Thành Đô', 'Cảng Dương Sơn', 'Ga Tây An'],
    utilities: ['Thủy Điện Tam Hiệp', 'Lưới Điện Quốc Gia', 'Năng Lượng Gió Cam Túc', 'Trung Tâm Dữ Liệu Thâm Quyến'],
    taxes: ['Thuế Quan Thương Mại', 'Thuế Phố Tài Chính'],
    zones: [
      {
        id: 0,
        name: 'Giang Nam Thủy Trấn',
        sub: 'Tường trắng ngói đen & cầu đá',
        ground: ['#26473a', '#356150', '#487d68', '#629e86'],
        road: ['#616366', '#7a7d80', '#96999c', '#b3b6ba'],
        band: ['#356150', '#f3f0e6', '#232629'],
        roof: ['#232629', '#34383d', '#474d54'],
        wall: ['#dcdad2', '#edebe4', '#faf8f2'],
      },
      {
        id: 1,
        name: 'Bắc Kinh & Tây An',
        sub: 'Cố Cung lưu ly vàng & Trường Thành',
        ground: ['#593825', '#754a31', '#945e3f', '#b57650'],
        road: ['#5c554f', '#756c65', '#91867d', '#ad9f95'],
        band: ['#de2910', '#ffde00', '#945e3f'],
        roof: ['#a87914', '#c99218', '#e6aa22'],
        wall: ['#9e2a22', '#bd342b', '#db4237'],
      },
      {
        id: 2,
        name: 'Tứ Xuyên & Vân Nam',
        sub: 'Rừng trúc xanh & cột đá mây mù',
        ground: ['#21452b', '#2f613c', '#418051', '#59a36b'],
        road: ['#54483d', '#6e5e50', '#8a7665', '#a68f7b'],
        band: ['#418051', '#ffd23f', '#21452b'],
        roof: ['#363d38', '#4a544d', '#606e64'],
        wall: ['#cfc5b4', '#e3d8c5', '#f2e8d5'],
      },
      {
        id: 3,
        name: 'Thượng Hải & Thâm Quyến',
        sub: 'Tháp Minh Châu & Phố Đông rực sáng',
        ground: ['#242638', '#333652', '#464a70', '#5e6394'],
        road: ['#434659', '#5b5f78', '#757a99', '#9298bd'],
        band: ['#ff4081', '#ffde00', '#333652'],
        roof: ['#362d59', '#4a3e7a', '#61529e'],
        wall: ['#9eb0d4', '#b8ccf2', '#d7e5ff'],
      },
    ],
    placesByZone: [
      [
        'Tây Hồ Hàng Châu', 'Cổ Trấn Ô Trấn', 'Lâm Viên Tô Châu', 'Thủy Trấn Chu Trang', 'Phu Tử Miếu Nam Kinh',
        'Đồi Trà Long Tỉnh', 'Phố Cổ Hoàng Sơn', 'Làng Cổ Hoành Thôn', 'Tháp Lôi Phong', 'Kênh Đào Đại Vận Hà',
        'Cổ Trấn Tây Đường', 'Hồ Thái Hồ', 'Phố Cổ Thiệu Hưng', 'Núi Phổ Đà',
      ],
      [
        'Tử Cấm Thành Cố Cung', 'Vạn Lý Trường Thành', 'Di Hòa Viên', 'Thiên Đàn Bắc Kinh', 'Binh Mã Dũng Tây An',
        'Tháp Đại Nhạn', 'Thành Cổ Bình Dao', 'Hang Đá Long Môn', 'Cung Điện Potala', ' Đôn Hoàng Nguyệt Nha',
        'Phố Cổ Lệ Giang', 'Ngõ Hồ Đồng Bắc Kinh', 'Lầu Chuông Tây An', 'Núi Thái Sơn',
      ],
      [
        'Cửu Trại Câu', 'Trương Gia Giới', 'Khu Gấu Trúc Thành Đô', 'Sông Li Giang Quế Lâm', 'Thành Cổ Phượng Hoàng',
        'Núi Nga Mi', 'Tượng Phật Lạc Sơn', 'Ruộng Bậc Thang Nguyên Dương', 'Hồ Nhĩ Hải Đại Lý', 'Khe Hổ Nhảy',
        'Phố Cẩm Lý Thành Đô', 'Thác Hoàng Quả Thụ', 'Dương Sóc Quế Lâm', ' Shangri-La Vân Nam',
      ],
      [
        'Bến Thượng Hải', 'Tháp Đông Phương Minh Châu', 'Trung Tâm Tài Chính Lujiazui', 'Phố Nam Kinh Thượng Hải', 'Đặc Khu Công Nghệ Thâm Quyến',
        'Tháp Quảng Châu Canton', 'Vịnh Victoria Cảng Thơm', 'Dự Viên Thượng Hải', 'Khu Tân Thiên Địa', 'Cầu Vượt Biển Chu Hải',
        'Phố Hồng Nhai Động Trùng Khánh', 'Trung Tâm Tiền Hải', 'Đảo Cổ Lãng Tự Hạ Môn', 'Đại Lộ Thế Kỷ Phố Đông',
      ],
    ],
  },
};

export const GROUP_META: Record<number, { color: string; label: string }> = {
  1: { color: '#9c623e', label: 'Khu 1' },
  2: { color: '#45b6e5', label: 'Khu 2' },
  3: { color: '#e05a9b', label: 'Khu 3' },
  4: { color: '#f29129', label: 'Khu 4' },
  5: { color: '#e0483e', label: 'Khu 5' },
  6: { color: '#ebd038', label: 'Khu 6' },
  7: { color: '#38b86d', label: 'Khu 7' },
  8: { color: '#3b6cf5', label: 'Khu 8' },
  9: { color: '#cdd3da', label: 'Bến & Ga' },
  10: { color: '#9ee37d', label: 'Tiện Ích' },
  11: { color: '#a855f7', label: 'Khu 9' },
  12: { color: '#14b8a6', label: 'Khu 10' },
  13: { color: '#f43f5e', label: 'Khu 11' },
  14: { color: '#eab308', label: 'Khu 12' },
  15: { color: '#6366f1', label: 'Khu 13' },
  16: { color: '#84cc16', label: 'Khu 14' },
  17: { color: '#ec4899', label: 'Khu 15' },
  18: { color: '#06b6d4', label: 'Khu 16' },
};

export const VN_BOARD =
  'g p1,60 k p1,60 t200 s200 p2,100 c p2,100 p2,120 ' +
  'j p3,140 u150 p3,140 p3,160 s200 p4,180 k p4,180 p4,200 ' +
  'f p5,220 c p5,220 p5,240 s200 p6,260 p6,260 u150 p6,280 ' +
  'x p7,300 p7,300 k p7,320 s200 c p8,350 t100 p8,400';

export function parseBoard(script: string): Tile[] {
  const raw = script.trim().split(/\s+/);
  if (raw.length % 4 !== 0) throw new Error('Số ô phải chia hết cho 4');
  const side = raw.length / 4;
  const vn = COUNTRIES.vn;
  let zCursor = [0, 0, 0, 0];
  let stIdx = 0;
  let utIdx = 0;
  return raw.map((tok, idx): Tile => {
    const [a, b] = tok.slice(1).split(',').map(Number);
    const zone = Math.floor(idx / side) % 4;
    switch (tok[0]) {
      case 'g':
        return { kind: 'go', name: vn.corners[0], zone };
      case 'k':
        return { kind: 'chest', name: 'Khí Vận', zone };
      case 'c':
        return { kind: 'chance', name: 'Cơ Hội', zone };
      case 'j':
        return { kind: 'jail', name: vn.corners[1], zone };
      case 'f':
        return { kind: 'free', name: vn.corners[2], zone };
      case 'x':
        return { kind: 'gotojail', name: vn.corners[3], zone };
      case 't':
        return { kind: 'tax', amount: a, name: a >= 180 ? vn.taxes[0] : vn.taxes[1], zone };
      case 'p': {
        const list = vn.placesByZone[zone];
        const name = list[zCursor[zone]++ % list.length];
        return { kind: 'lot', group: a, price: b, name, zone };
      }
      case 's':
        return { kind: 'station', group: 9, price: a, name: vn.stations[stIdx++ % vn.stations.length], zone };
      case 'u':
        return { kind: 'utility', group: 10, price: a, name: vn.utilities[utIdx++ % vn.utilities.length], zone };
      default:
        throw new Error('Token lạ: ' + tok);
    }
  });
}

// Compute exact 4-edge counts [e0, e1, e2, e3] (each includes 1 corner) for ANY even total >= 24
// e.g. 40 -> [10,10,10,10], 50 (+10) -> [13,12,13,12], 60 (+20) -> [15,15,15,15], 70 (+30) -> [18,17,18,17]
export function edgeCountsForTotal(totalTiles: number): [number, number, number, number] {
  const even = Math.max(24, Math.round(totalTiles / 2) * 2);
  const half = even / 2;
  const horiz = Math.ceil(half / 2);
  const vert = Math.floor(half / 2);
  return [horiz, vert, horiz, vert];
}

const LOT_GROUPS = [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18];

export function buildCountryBoard(
  countryId: CountryId,
  extraTiles = 0,
  customPlaceNames: string[] = [],
): Tile[] {
  const pack = COUNTRIES[countryId];
  if (extraTiles === 0 && customPlaceNames.length === 0 && countryId === 'vn') {
    return parseBoard(VN_BOARD);
  }

  const total = 40 + Math.max(0, Math.round(extraTiles / 2) * 2);
  const edges = edgeCountsForTotal(total);

  // Build flat lot pool per zone, injecting user custom names first if provided
  const customClean = customPlaceNames.map((s) => s.trim()).filter(Boolean);
  let customPtr = 0;

  const board: Tile[] = [];
  let stPtr = 0;
  let utPtr = 0;
  let lotGroupCursor = 0;
  let lotsInCurGroup = 0;

  const cornerKinds: Array<'go' | 'jail' | 'free' | 'gotojail'> = ['go', 'jail', 'free', 'gotojail'];

  for (let zone = 0; zone < 4; zone++) {
    const edgeLen = edges[zone];
    board.push({ kind: cornerKinds[zone], name: pack.corners[zone], zone });

    const innerCount = edgeLen - 1;
    const midSlot = Math.floor(innerCount / 2);
    let zonePlaceIdx = 0;

    // Start a fresh street group at each zone boundary so colors map cleanly to zones
    if (lotsInCurGroup > 0) {
      lotGroupCursor = Math.min(LOT_GROUPS.length - 1, lotGroupCursor + 1);
      lotsInCurGroup = 0;
    }

    for (let k = 1; k <= innerCount; k++) {
      // Place station at midpoint of every edge (plus a 2nd station on very long edges >= 16)
      if (k === midSlot || (innerCount >= 16 && k === innerCount - 3)) {
        board.push({
          kind: 'station',
          group: 9,
          price: 200,
          name: pack.stations[stPtr++ % pack.stations.length],
          zone,
        });
        continue;
      }
      // Tax tiles on edge 0 & edge 3
      if ((zone === 0 && k === 4) || (zone === 3 && k === innerCount - 1)) {
        board.push({
          kind: 'tax',
          amount: zone === 0 ? 200 : 120,
          name: zone === 0 ? pack.taxes[0] : pack.taxes[1],
          zone,
        });
        continue;
      }
      // Utility on edge 1 & edge 2 (and extra utilities on expanded maps)
      if (((zone === 1 || zone === 2) && k === 2) || (innerCount >= 15 && (zone === 0 || zone === 3) && k === 2)) {
        board.push({
          kind: 'utility',
          group: 10,
          price: 150,
          name: pack.utilities[utPtr++ % pack.utilities.length],
          zone,
        });
        continue;
      }
      // Chance / Community Chest every ~5th slot
      if (k === 3 && (zone === 0 || zone === 3)) {
        board.push({ kind: 'chest', name: `Khí Vận ${pack.zones[zone].name}`, zone });
        continue;
      }
      if (k === innerCount - 2 && (zone === 0 || zone === 1 || zone === 2 || zone === 3)) {
        board.push({
          kind: zone % 2 === 0 ? 'chance' : 'chest',
          name: zone % 2 === 0 ? `Cơ Hội ${pack.zones[zone].name}` : `Khí Vận ${pack.zones[zone].name}`,
          zone,
        });
        continue;
      }

      // Otherwise: Property Lot! Group in clusters of 3 lots (2 on very first group)
      const maxPerGroup = lotGroupCursor === 0 ? 2 : 3;
      if (lotsInCurGroup >= maxPerGroup && lotGroupCursor < LOT_GROUPS.length - 1) {
        lotGroupCursor++;
        lotsInCurGroup = 0;
      }
      const grp = LOT_GROUPS[lotGroupCursor];
      lotsInCurGroup++;

      const progress = (zone * innerCount + k) / (total - 4);
      const rawPrice = 60 + Math.round((progress * 380) / 20) * 20 + (lotsInCurGroup === maxPerGroup ? 20 : 0);

      let placeName: string;
      if (customPtr < customClean.length) {
        placeName = customClean[customPtr++];
      } else {
        const pool = pack.placesByZone[zone];
        const base = pool[zonePlaceIdx % pool.length].trim();
        const cycle = Math.floor(zonePlaceIdx / pool.length);
        placeName = cycle === 0 ? base : `${base} ${cycle + 1}`;
        zonePlaceIdx++;
      }

      board.push({
        kind: 'lot',
        group: grp,
        price: rawPrice,
        name: placeName,
        zone,
      });
    }
  }

  return board;
}

export type CardDef =
  | { title: string; text: string; fx: 'cash'; amount: number }
  | { title: string; text: string; fx: 'gotoKind'; target: 'go' | 'lastLot' | 'midStation'; passGo: boolean }
  | { title: string; text: string; fx: 'step'; delta: number }
  | { title: string; text: string; fx: 'jail' }
  | { title: string; text: string; fx: 'jailFree' }
  | { title: string; text: string; fx: 'repairs'; house: number; hotel: number }
  | { title: string; text: string; fx: 'collectEach'; amount: number };

export const CHANCE_CARDS: CardDef[] = [
  { title: 'Chuyến Tàu Tốc Hành', text: 'Tiến thẳng về ô Xuất Phát, nhận 200đ.', fx: 'gotoKind', target: 'go', passGo: true },
  { title: 'Trung Tâm Phồn Hoa', text: 'Tiến thẳng tới khu đất đắt giá nhất bàn cờ!', fx: 'gotoKind', target: 'lastLot', passGo: true },
  { title: 'Chuyển Tuyến Đường Sắt', text: 'Đi tới nhà ga trung tâm, qua Xuất Phát nhận 200đ.', fx: 'gotoKind', target: 'midStation', passGo: true },
  { title: 'Tránh Kẹt Xe', text: 'Lùi lại 3 ô.', fx: 'step', delta: -3 },
  { title: 'Cổ Tức Bùng Nổ', text: 'Thương vụ thắng lớn, nhận 150đ.', fx: 'cash', amount: 150 },
  { title: 'Phạt Tốc Độ', text: 'Nộp phạt giao thông 60đ.', fx: 'cash', amount: -60 },
  { title: 'Thanh Tra Xây Dựng', text: 'Bảo trì 25đ mỗi nhà, 100đ mỗi khách sạn.', fx: 'repairs', house: 25, hotel: 100 },
  { title: 'Vi Phạm Quy Hoạch', text: 'Vào thẳng Trại Giam, không nhận tiền Xuất Phát.', fx: 'jail' },
];

export const CHEST_CARDS: CardDef[] = [
  { title: 'Lễ Hội Mùa Thu Hoạch', text: 'Nhận thưởng cộng đồng 120đ.', fx: 'cash', amount: 120 },
  { title: 'Hoàn Thuế Cuối Năm', text: 'Nhận lại 80đ tiền thuế.', fx: 'cash', amount: 80 },
  { title: 'Mừng Khai Trương', text: 'Thu 35đ từ mỗi đối thủ còn thi đấu.', fx: 'collectEach', amount: 35 },
  { title: 'Giấy Bảo Lãnh Đặc Biệt', text: 'Giữ thẻ này để miễn phí ra khỏi Trại Giam 1 lần.', fx: 'jailFree' },
  { title: 'Tu Bổ Cảnh Quan', text: 'Đóng góp 50đ chỉnh trang đô thị.', fx: 'cash', amount: -50 },
  { title: 'Phí Vệ Sinh Khu Phố', text: 'Đóng 20đ mỗi nhà, 80đ mỗi khách sạn.', fx: 'repairs', house: 20, hotel: 80 },
  { title: 'Vé Tốc Hành Xuyên Vùng', text: 'Tiến thêm 4 ô phía trước.', fx: 'step', delta: 4 },
  { title: 'Quỹ Đổi Mới Sáng Tạo', text: 'Nhận tài trợ khởi nghiệp 100đ.', fx: 'cash', amount: 100 },
];
