  // ---------- Calculator: the shared smart shipping calculator (dist/p/ship-calc.js) ----------
  // Rates, fees, peak surcharge, presets. The server never sends the supplier any fee or client price (server/shipping.mjs).
  ICON.calc = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M12 12h2M16 12h0M8 16h2M12 16h2M16 16h0"/></svg>';
  const CALC_ZH = {
    // The simple calculator (23 Dec 2026)
    // A copied page instead of a login-only link (24 Dec 2026)
    'No weight found. Type it below.': '没有找到重量，请在下面输入。', 'No price found. Type it below.': '没有找到价格，请在下面输入。', 'This option has no price of its own here. Check it and type it below.': '这个选项在这里没有单独的价格，请核对后在下面输入。', 'The price is filled in.': '价格已填好。', 'Copy the page instead': '请改为复制页面', 'Open the product page': '打开商品页面', 'Click the product name on that page, then press': '在该页面点一下商品名称，然后按', 'The price and weight are not in this copy. Click the product name on that page, select all, copy, and paste again. On a phone, add a screenshot instead.': '复制的内容里没有价格和重量。请在商品页面点一下商品名称，全选、复制，再粘贴一次。手机上请改为添加截图。', 'The packing weight is missing, so there is no price yet. Try again in a minute, or type the packed weight.': '缺少包装重量，暂时无法给出价格。请过一分钟再试，或输入含包装的重量。', 'then': '然后按', 'Come back here and press': '回到这里按', 'On a phone: add a screenshot of the page as a photo instead.': '手机上：请把页面截图作为图片添加。', 'Paste the product link or type the weight.': '请粘贴商品链接或输入重量。', 'Taobao and Tmall open only after a login, so the link alone cannot be read.': '淘宝和天猫需要登录才能打开，所以无法只用链接读取。', 'The page could not be read from the link.': '无法通过链接读取该页面。', 'The 1688 reader is not available right now.': '1688读取功能目前不可用。', 'You already read 100 listings today. Try again tomorrow or fill in by hand.': '今天已读取 100 个页面。请明天再试或手动填写。',
    'What is the product?': '是什么商品？', 'Paste a product link': '粘贴商品链接', 'Get price': '获取价格', 'Or add a photo': '或添加照片', 'Drag it here, paste it with Ctrl+V, or click to choose one.': '拖到这里、按 Ctrl+V 粘贴，或点击选择。', 'Link not working? Paste the page text': '链接打不开？粘贴页面文字', 'No link? Type the weight': '没有链接？直接输入重量', 'Product price ($)': '商品价格（$）', 'Where is it going?': '寄到哪里？', 'Rates and fees': '费率和费用', 'Type the packed weight to see the price.': '输入含包装的重量，即可看到价格。', 'The packed weight must be at least 0.05 kg.': '含包装的重量至少要 0.05 公斤。', 'Paste a link, or type the weight, to see the price.': '粘贴链接或输入重量，即可看到价格。', 'packing included': '含包装', 'Total cost': '总成本', 'Add the product price to see the total cost.': '输入商品价格，即可看到总成本。', 'Charged as': '计费重量', 'because the box is big': '（箱子较大）', 'Copy': '复制', 'Pick the option': '选择款式', 'More details': '更多详情', 'Box size, type of product and how the price is made': '箱子尺寸、商品类型、价格怎么算', 'Past prices': '以往价格', 'Prices made before, and your saved presets': '以前算过的价格和保存的预设', 'How the price is made': '价格怎么算', 'Weight × price per kg': '重量 × 每公斤价格', 'Fixed fee per parcel': '每个包裹固定费', 'fixed fee per parcel': '每个包裹固定费', 'Copy all options': '复制全部款式', 'Done. The weight and the price are filled in.': '完成。重量和价格已填好。', 'Paste a product link or type the weight, and see the total cost.': '粘贴商品链接或输入重量，即可看到总成本。',
    'Calculator': '运费计算器', 
    'Options': '设置', 'Calculator options': '计算器设置', 'Destination': '目的地', 'Product type': '产品类型', 'Packed weight (kg)': '含包装重量（公斤）', 'Size L × W × H (cm)': '尺寸 长 × 宽 × 高（厘米）',
    'e.g. 0.25': '例如 0.25', 'Length': '长', 'Width': '宽', 'Height': '高', 'Shipping fee': '运费', 'Enter a weight.': '请输入重量。', 
    'General goods': '普通货物', 'Battery / sensitive': '带电 / 敏感货', 'Cosmetics / liquids / food': '化妆品 / 液体 / 食品', 'General': '普通', 'Battery': '带电', 'Cosmetics': '化妆品',
    'kg': '公斤', 'cm': '厘米', 'by box size': '体积重', 'EU tax': '欧盟税', 'Includes the Q4 peak rate': '含第四季度旺季价', 'until 1 January': '至1月1日', 'Includes the peak rate': '含旺季价', 'until': '至',
    'Estimated rate (not confirmed by the supplier yet).': '估算价（尚未确认）。', 'Rounded up': '已进位', 'per kg': '每公斤', '$ per kg': '美元/公斤',
    'Compare all countries': '比较所有国家', 'Save as preset': '保存为预设', 'Preset name, e.g. Lighter 0.1 kg battery': '预设名称，例如 打火机 0.1 公斤带电', 'Preset name': '预设名称', 'Save': '保存', 'Cancel': '取消',
    'Enter a weight first.': '请先输入重量。', 'Saved presets': '已保存的预设', 'No presets yet. Fill the calculator and press Save as preset.': '还没有预设。填好后点“保存为预设”。', 'Remove preset': '删除预设',
    'Last quotes': '最近报价', 'Your last 10 quotes show here.': '这里显示最近 10 次报价。', 
    'Real weight vs weight by box size': '实际重量与体积重', 'Real weight': '实际重量', 'Weight by box size': '体积重', 'Charged': '计费重量', 'The weight by box size is charged.': '按体积重计费。', 'The real weight is charged.': '按实际重量计费。',
    'To be charged the real weight, make the box smaller:': '要按实际重量计费，需把箱子做小：', 'Shrink any one of these.': '缩小其中任意一个即可。', 'Enter a weight to compare the countries.': '输入重量即可比较各国。',
    'Country': '国家', 'Rate per kg': '每公斤价格', 'Total': '合计', '+ Add destination': '+ 添加目的地', 'Save destination': '保存目的地', 'Destination saved.': '目的地已保存。', 'EU tax (adds $4.00 per parcel)': '欧盟税（每个包裹加 $4.00）',
    'Type the real rate per kg. The Q4 +$1 is not added to custom destinations.': '请输入真实的每公斤价格。自定义目的地不加第四季度的 +$1。', 'Custom destinations': '自定义目的地', 'Remove': '删除', 'Close': '关闭',
    'Rates per country': '各国费率', '$ per kg, normal rates. The peak surcharge is added on top. A hidden country is not offered in the calculator.': '美元/公斤，正常价格，旺季加价另加。隐藏的国家不在计算器里显示。',
    'edited': '已修改', 'Hidden': '已隐藏', 'Shown': '显示中', 'Fees': '费用', 'Registration fee (USD)': '挂号费（美元）', 'EU tax (USD)': '欧盟税（美元）', 'Size divisor': '体积重除数', 'cm³ per kg. Empty = the standard value.': '立方厘米/公斤。留空 = 标准值。',
    'Rounding': '进位', 'No rounding': '不进位', 'Up to the next $0.50': '进位到下一个 $0.50', 'Up to the next $1': '进位到下一个 $1', 'Peak / season surcharge': '旺季加价', 'Peak surcharge is on': '旺季加价已开启', 'Extra per kg (USD)': '每公斤加价（美元）',
    'Starts on': '开始日期', 'optional': '可选', 'Normal rates are back on': '恢复正常价格的日期', 'could not be refreshed today': '今天无法更新', 'added on the built-in countries, not on countries you added': '加在内置国家上，不加在你添加的国家上', 'Save options': '保存设置',
    'e.g. 10': '例如 10', 'Product': '产品', 'shipping': '运费', 'Cost': '总成本',
    'Enter the weight or the size to compare the countries.': '输入重量或尺寸即可比较各国。', 'Enter the weight or the size first.': '请先输入重量或尺寸。', 'Estimate from the size only (weight unknown).': '仅按尺寸估算（重量未知）。', 'It costs more if the parcel is heavier than': '如果包裹重于以下重量，运费会更高：', 'Estimate from the weight only (size unknown).': '仅按重量估算（尺寸未知）。', 'Same price if the box is at most': '箱子不超过以下尺寸时价格不变：', 'unknown': '未知', 'Estimated from the size. Add the weight when you know it.': '按尺寸估算。知道重量后请补上。',
    'for reference only, not used in the price': '仅供参考，不计入价格', 'not on the listing: type the weight': '页面上没有：请输入重量',
    'Registration fee must be a number from 0 to 100.': '挂号费必须是 0 到 100 的数字。', 'Each rate must be a number from 0 to 200 ($ per kg).': '每个价格必须是 0 到 200 的数字（美元/公斤）。', 'Choose a country from the list.': '请从列表中选择国家。',
    'Give the preset a name (up to 40 characters).': '请给预设起个名字（最多 40 个字符）。', 'Check the country, weight and size.': '请检查国家、重量和尺寸。', 'The peak must start before it ends.': '旺季必须先开始再结束。',
    'What is it made of?': '是什么材质？',
    'estimates the weight when it is empty': '未填重量时用来估算重量',
    'Not sure': '不确定',
    'Light / soft (foam, fabric, plush, paper)': '轻 / 软（海绵、布料、毛绒、纸）',
    'Medium (plastic, wood, mixed)': '中等（塑料、木头、混合）',
    'Heavy (metal, glass, ceramic, liquids)': '重（金属、玻璃、陶瓷、液体）',
    'How is it packed?': '怎么包装？',
    'Rigid box (keeps its size)': '硬盒（尺寸不变）',
    'Soft, squeezed into a bag': '软物，压缩装袋',
    'Soft, vacuum-packed': '软物，真空压缩',
    'Weight estimated from the size and material:': '按尺寸和材质估算重量：',
    'about': '约',
    'Weight by box size uses the packed size': '体积重按包装后的尺寸计算', 'Every side is under 40 cm: charged by weight only.': '每边都小于 40 厘米：只按实际重量计费。',
    'squeezed into a bag': '压缩装袋',
    'vacuum-packed': '真空压缩',
    'of the product size': '占产品尺寸',
    'This is the maximum if shipped as a rigid box.': '这是按硬盒寄送时的最高价。',
    'Estimated weight': '估算重量',
    'Packed weight by box size': '包装后体积重',
    'off': '已关闭',
    'The estimated weight is charged.': '按估算重量计费。',
    'Estimates': '估算',
    'Used when the weight is empty or the item is soft. Estimated weight = size × density, shown as a range of ±25%.': '重量为空或物品较软时使用。估算重量 = 尺寸 × 密度（±25%）。',
    'Light / soft density (g/cm³)': '轻 / 软 密度（克/立方厘米）',
    'Medium density (g/cm³)': '中等密度（克/立方厘米）',
    'Heavy density (g/cm³)': '重 密度（克/立方厘米）',
    'Squeezed-bag factor': '压缩装袋系数',
    'Vacuum-pack factor': '真空压缩系数',
    'share of the product size, 0.05 to 1': '占产品尺寸的比例，0.05 到 1',
    'Use weight by box size': '使用体积重',
    'turn off for lines that charge the real weight only': '只按实际重量计费的线路请关闭',
    'Light / soft density must be a number from 0.01 to 3.': '轻 / 软 密度必须是 0.01 到 3 的数字。',
    'Medium density must be a number from 0.01 to 3.': '中等密度必须是 0.01 到 3 的数字。',
    'Heavy density must be a number from 0.01 to 3.': '重 密度必须是 0.01 到 3 的数字。',
    'Squeezed-bag packing factor must be a number from 0.05 to 1.': '压缩装袋系数必须是 0.05 到 1 的数字。',
    'Vacuum-pack factor must be a number from 0.05 to 1.': '真空压缩系数必须是 0.05 到 1 的数字。',
    'Size-based weight must be on or off.': '体积重必须选择开启或关闭。',
    
    'Paste an AliExpress, Alibaba, Taobao or 1688 link. The calculator fills in only what the listing says and estimates the rest.': '粘贴速卖通、阿里巴巴、淘宝或1688链接。只填页面写明的内容，其余为估算。',
    'Product link': '商品链接',
    'Read': '读取',
    
    'Use a link instead': '改用链接',
    'Paste the product page text here: title, price, size, weight, packaging': '在此粘贴商品页面文字：标题、价格、尺寸、重量、包装',
    'Listing text': '页面文字',
    'Read the text': '读取文字',
    'Paste the listing text first.': '请先粘贴页面文字。',
    'Paste a link first.': '请先粘贴链接。',
    'Reading the listing…': '正在读取…',
    
    'not on the listing': '页面上没有',
    'from listing': '来自页面',
    'from 1688': '来自1688',
    'Options in your photo': '图片中的选项', 'Calculator history': '计算器记录', 'Earlier quote': '早前的报价', 'No quotes yet.': '还没有报价。', 'Everyone’s quotes, newest first: who used the calculator and what it gave.': '所有人的报价，最新的在前：谁用了计算器，算出了什么。', 'Press Use on a 1688 product to see its own options with their prices.': '在1688商品上点“使用”可查看它自己的选项和价格。', 'Sorted by sales on 1688: the AI photo comparison failed, so these may not match. Try again in a minute.': '按1688销量排序：AI图片对比失败，可能不准。请一分钟后再试。', 'packaging, estimated by AI': '包装，AI估算',
    'Comparing your photo with products on 1688.': '正在把你的图片和1688上的商品对比。', 
    'Same product': '同款',
    'Branded product:': '品牌商品：',
    '1688 only shows look-alike copies, so their price is much lower than the real one.': '1688上只有外观相似的仿款，价格比正品低很多。',
    'Use the price in your photo': '使用图片中的价格',
    'Looking for the product…': '正在查找商品…',
    'Could not open this photo. Try another one.': '无法打开这张图片。请换一张试试。',
    'Closest products on 1688. Press Use on the right one.': '1688上最相似的商品。在正确的商品上点"使用"。',
    'Sold': '已售',
    'The 1688 reader is not set up yet (NEXSCOPE_API_KEY missing in Vercel).': '1688读取功能尚未设置（Vercel 中缺少 NEXSCOPE_API_KEY）。',
    'The 1688 reader is not set up correctly (check NEXSCOPE_API_KEY in Vercel).': '1688读取功能设置有误（请检查 Vercel 中的 NEXSCOPE_API_KEY）。',
    'The 1688 reader is busy right now. Try again in a minute or fill in by hand.': '1688读取功能目前繁忙。请一分钟后再试或手动填写。',
    'The 1688 reader did not answer, so the real 1688 package weight is missing. Check the weight by hand.': '1688读取功能没有响应，缺少1688的真实包装重量，请手动核对重量。',
    'No 1688 products found for this photo. Try a clearer photo of the product alone.': '没找到匹配的1688商品。请换一张只有商品的清晰图片。',
    'Choose a photo (JPG, PNG or WEBP) or paste an image link that starts with https://': '请选择图片（JPG、PNG、WEBP），或粘贴 https:// 图片链接。',
    'estimated': '估算',
    'Currency rate used': '使用的汇率',
    'updated automatically': '自动更新',
    'set in Options': '在设置中设定',
    'stored rate': '已保存的汇率',
    'unknown currency: enter the price in dollars': '货币未知：请输入美元价格',
    'package': '包装',
    'product': '产品',
    'not on the listing, estimated from the size and material': '页面上没有，按尺寸和材质估算',
    'What was read': '读取的内容',
    'Value': '数值',
    'Source': '来源',
    'Price': '价格',
    'Size': '尺寸',
    'Weight': '重量',
    'Material': '材质',
    'Packing': '包装方式',
    
    'Currency rates': '汇率',
    'US dollars for 1 unit of the currency. Used to turn a listing price into dollars.': '1 单位该货币对应的美元。用于把页面价格换算成美元。',
    
    'Paste a full product link that starts with https://': '请粘贴以 https:// 开头的完整商品链接。',
    
    
    'Copied': '已复制',
    'Could not copy': '无法复制',
    'Variants': '款式',
    'Variant': '款式',
    'Use': '使用',
    
    
    'Weight / size': '重量 / 尺寸',
    'Shipping': '运费',
    'Euro (EUR)': '欧元 (EUR)',
    'British pound (GBP)': '英镑 (GBP)',
    'Canadian dollar (CAD)': '加元 (CAD)',
    'Australian dollar (AUD)': '澳元 (AUD)',
    'Japanese yen (JPY)': '日元 (JPY)',
    'Hong Kong dollar (HKD)': '港元 (HKD)',
    'Singapore dollar (SGD)': '新加坡元 (SGD)',
    'Chinese yuan (CNY)': '人民币 (CNY)',
    'Philippine peso (PHP)': '菲律宾比索 (PHP)',
    'Israeli shekel (ILS)': '以色列新谢克尔 (ILS)',
    'Update the rates automatically once a day': '每天自动更新一次汇率',
    'From a free public source. A rate you type here is kept for a day.': '来自免费公开来源。你在这里输入的汇率会保留一天。',
    'Paste a link or the listing text.': '请粘贴链接或页面文字。',
    'Paste a full link that starts with https://': '请粘贴以 https:// 开头的完整链接。',
    'This link is not from AliExpress, Alibaba, Taobao, Tmall or 1688.': '这个链接不是速卖通、阿里巴巴、淘宝、天猫或1688的。',
   
   
    'The listing reader is not set up yet (GEMINI_API_KEY missing in Vercel).': '页面读取功能尚未设置（Vercel 中缺少 GEMINI_API_KEY）。',
    'The free daily limit of the listing reader is reached. Try again later or fill in by hand.': '今日免费读取额度已用完。请稍后再试或手动填写。',
    'The listing reader is busy right now. Try again in a minute or fill in by hand.': '页面读取功能目前繁忙。请一分钟后再试或手动填写。',
    'The listing could not be understood. Fill in by hand.': '无法理解该页面。请手动填写。',
   
    'Automatic currency rates must be on or off.': '自动汇率必须选择开启或关闭。',
    'Currency rates must be numbers from 0.0001 to 100.': '汇率必须是 0.0001 到 100 的数字。',
  };
  const CALC_COUNTRY_ZH = {
    'United States': '美国', 'United Kingdom': '英国', 'Canada': '加拿大', 'Australia': '澳大利亚', 'Germany': '德国', 'Italy': '意大利', 'France': '法国', 'Spain': '西班牙', 'Netherlands': '荷兰', 'Israel': '以色列',
    'Austria': '奥地利', 'Belgium': '比利时', 'Bulgaria': '保加利亚', 'Czechia': '捷克', 'Denmark': '丹麦', 'Latvia': '拉脱维亚', 'Poland': '波兰', 'Portugal': '葡萄牙', 'Slovakia': '斯洛伐克', 'Switzerland': '瑞士', 'Norway': '挪威',
    'Japan': '日本', 'South Korea': '韩国', 'Singapore': '新加坡', 'Hong Kong': '中国香港', 'United Arab Emirates': '阿联酋', 'Saudi Arabia': '沙特阿拉伯', 'Turkey': '土耳其', 'India': '印度', 'Thailand': '泰国', 'Malaysia': '马来西亚',
    'New Zealand': '新西兰', 'South Africa': '南非', 'Mexico': '墨西哥', 'Brazil': '巴西', 'Sweden': '瑞典', 'Finland': '芬兰', 'Ireland': '爱尔兰', 'Greece': '希腊', 'Romania': '罗马尼亚', 'Hungary': '匈牙利',
    'Croatia': '克罗地亚', 'Slovenia': '斯洛文尼亚', 'Lithuania': '立陶宛', 'Estonia': '爱沙尼亚', 'Luxembourg': '卢森堡', 'Cyprus': '塞浦路斯', 'Malta': '马耳他', 'Iceland': '冰岛', 'Ukraine': '乌克兰', 'Serbia': '塞尔维亚',
  };
  for (const [k, v] of Object.entries(CALC_ZH)) if (!(k in ZH)) ZH[k] = v;
  const calcT = s => {
    if (lang !== 'zh') return s;
    const m = /^(.*?)( \((?:estimate|custom)\))?$/.exec(s), base = CALC_COUNTRY_ZH[m[1]];
    if (base) return base + (m[2] ? (m[2].includes('estimate') ? '（估算）' : '（自定义）') : '');
    return ZH[s] || s;
  };
  const calculatorHTML = () => `<div class="sp-head"><div><h1>${t('Calculator')}</h1><p class="sp-intro">${t('Paste a product link or type the weight, and see the total cost.')}</p></div></div>
    <section class="card card-pad sp-shipcalc" data-ship-root>${S.ship ? '' : (S.error || loading())}</section>`;
  function mountCalculator() {
    const root = $('[data-ship-root]'); if (!root || !S.ship || !window.DLShip) return;
    S.shipState ||= {};
    window.DLShip.mount(root, { role: 'supplier', t: calcT, money, lang: () => lang, base: '/supplier/shipping', state: S.shipState, storageKey: 'dl_calc_history_supplier',
      data: S.ship, onData: d => { S.ship = d; }, call: (path, o) => api(path, o) });
  }
