  // ---------- Calculator: the shared smart shipping calculator (dist/p/ship-calc.js) ----------
  // Rates, fees, peak surcharge, presets. The server never sends the supplier any fee or client price (server/shipping.mjs).
  ICON.calc = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M12 12h2M16 12h0M8 16h2M12 16h2M16 16h0"/></svg>';
  const CALC_ZH = {
    'Calculator': '运费计算器', 'Shipping price to every country, with the size-based weight. Change the rates in Options.': '计算寄往各国的运费，含体积重。费率可在“设置”里修改。',
    'Options': '设置', 'Calculator options': '计算器设置', 'Destination': '目的地', 'Product type': '产品类型', 'Weight (kg)': '重量（公斤）', 'Size L × W × H (cm)': '尺寸 长 × 宽 × 高（厘米）',
    'e.g. 0.25': '例如 0.25', 'Length': '长', 'Width': '宽', 'Height': '高', 'Shipping fee': '运费', 'Enter a weight.': '请输入重量。', 'Shipping fee to': '运费至',
    'General goods': '普通货物', 'Battery / sensitive': '带电 / 敏感货', 'Cosmetics / liquids / food': '化妆品 / 液体 / 食品', 'General': '普通', 'Battery': '带电', 'Cosmetics': '化妆品',
    'kg': '公斤', 'cm': '厘米', 'size-based': '体积重', 'registration': '挂号费', 'EU tax': '欧盟税', 'Includes the Q4 peak rate': '含第四季度旺季价', 'until 1 January': '至1月1日', 'Includes the peak rate': '含旺季价', 'until': '至',
    'Estimated rate (not confirmed by the supplier yet).': '估算价（尚未确认）。', 'Rounded up': '已进位', 'per kg': '每公斤', '$ per kg': '美元/公斤',
    'Compare all countries': '比较所有国家', 'Save as preset': '保存为预设', 'Preset name, e.g. Lighter 0.1 kg battery': '预设名称，例如 打火机 0.1 公斤带电', 'Preset name': '预设名称', 'Save': '保存', 'Cancel': '取消',
    'Enter a weight first.': '请先输入重量。', 'Saved presets': '已保存的预设', 'No presets yet. Fill the calculator and press Save as preset.': '还没有预设。填好后点“保存为预设”。', 'Remove preset': '删除预设',
    'Last quotes': '最近报价', 'Your last 10 quotes show here.': '这里显示最近 10 次报价。', 'Enter the weight and the size to compare the real and the size-based weight.': '输入重量和尺寸，可比较实际重量和体积重。',
    'Real weight vs size-based weight': '实际重量与体积重', 'Real weight': '实际重量', 'Size-based weight': '体积重', 'Charged': '计费重量', 'The size-based weight is charged.': '按体积重计费。', 'The real weight is charged.': '按实际重量计费。',
    'To be charged the real weight, make the box smaller:': '要按实际重量计费，需把箱子做小：', 'Shrink any one of these.': '缩小其中任意一个即可。', 'Enter a weight to compare the countries.': '输入重量即可比较各国。',
    'Country': '国家', 'Rate per kg': '每公斤价格', 'Total': '合计', '+ Add destination': '+ 添加目的地', 'Save destination': '保存目的地', 'Destination saved.': '目的地已保存。', 'EU tax (adds $4.00 per parcel)': '欧盟税（每个包裹加 $4.00）',
    'Type the real rate per kg. The Q4 +$1 is not added to custom destinations.': '请输入真实的每公斤价格。自定义目的地不加第四季度的 +$1。', 'Custom destinations': '自定义目的地', 'Remove': '删除', 'Close': '关闭',
    'Rates per country': '各国费率', '$ per kg, normal rates. The peak surcharge is added on top. A hidden country is not offered in the calculator.': '美元/公斤，为正常价格，旺季加价另外加。隐藏的国家不会出现在计算器里。',
    'edited': '已修改', 'Hidden': '已隐藏', 'Shown': '显示中', 'Fees': '费用', 'Registration fee (USD)': '挂号费（美元）', 'EU tax (USD)': '欧盟税（美元）', 'Size divisor': '体积重除数', 'cm³ per kg. Empty = the standard value.': '立方厘米/公斤。留空 = 标准值。',
    'Rounding': '进位', 'No rounding': '不进位', 'Up to the next $0.50': '进位到下一个 $0.50', 'Up to the next $1': '进位到下一个 $1', 'Peak / season surcharge': '旺季加价', 'Peak surcharge is on': '旺季加价已开启', 'Extra per kg (USD)': '每公斤加价（美元）',
    'Starts on': '开始日期', 'optional': '可选', 'Normal rates are back on': '恢复正常价格的日期', 'Save options': '保存设置',
    'Product price (USD)': '产品价格（美元）', 'optional, adds the product to the cost': '可选，会把产品价格加进总成本', 'e.g. 10': '例如 10', 'Cost to': '总成本 - 寄往', 'Product': '产品', 'shipping': '运费', 'Cost': '总成本',
    'Enter the weight or the size (or both).': '请输入重量或尺寸（或两者）。', 'Enter the weight or the size to compare the countries.': '输入重量或尺寸即可比较各国。', 'Enter the weight or the size first.': '请先输入重量或尺寸。', 'Estimate from the size only (weight unknown).': '仅按尺寸估算（重量未知）。', 'It costs more if the parcel is heavier than': '如果包裹重于以下重量，运费会更高：', 'Estimate from the weight only (size unknown).': '仅按重量估算（尺寸未知）。', 'Same price if the box is at most': '箱子不超过以下尺寸时价格不变：', 'unknown': '未知', 'Estimated from the size. Add the weight when you know it.': '按尺寸估算。知道重量后请补上。',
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
    'Size-based weight uses the packed size': '体积重按包装后的尺寸计算',
    'squeezed into a bag': '压缩装袋',
    'vacuum-packed': '真空压缩',
    'of the product size': '占产品尺寸',
    'This is the maximum if shipped as a rigid box.': '这是按硬盒寄送时的最高价。',
    'Estimated weight': '估算重量',
    'Packed size-based weight': '包装后体积重',
    'off': '已关闭',
    'The estimated weight is charged.': '按估算重量计费。',
    'Estimates': '估算',
    'Used when the weight is empty or the item is soft. Estimated weight = size × density, shown as a range of ±25%.': '重量为空或物品较软时使用。估算重量 = 尺寸 × 密度，显示 ±25% 的范围。',
    'Light / soft density (g/cm³)': '轻 / 软 密度（克/立方厘米）',
    'Medium density (g/cm³)': '中等密度（克/立方厘米）',
    'Heavy density (g/cm³)': '重 密度（克/立方厘米）',
    'Squeezed-bag factor': '压缩装袋系数',
    'Vacuum-pack factor': '真空压缩系数',
    'share of the product size, 0.05 to 1': '占产品尺寸的比例，0.05 到 1',
    'Use size-based weight': '使用体积重',
    'turn off for lines that charge the real weight only': '只按实际重量计费的线路请关闭',
    'Light / soft density must be a number from 0.01 to 3.': '轻 / 软 密度必须是 0.01 到 3 的数字。',
    'Medium density must be a number from 0.01 to 3.': '中等密度必须是 0.01 到 3 的数字。',
    'Heavy density must be a number from 0.01 to 3.': '重 密度必须是 0.01 到 3 的数字。',
    'Squeezed-bag packing factor must be a number from 0.05 to 1.': '压缩装袋系数必须是 0.05 到 1 的数字。',
    'Vacuum-pack factor must be a number from 0.05 to 1.': '真空压缩系数必须是 0.05 到 1 的数字。',
    'Size-based weight must be on or off.': '体积重必须选择开启或关闭。',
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
  const calculatorHTML = () => `<div class="sp-head"><div><h1>${t('Calculator')}</h1><p class="sp-intro">${t('Shipping price to every country, with the size-based weight. Change the rates in Options.')}</p></div></div>
    <section class="card card-pad sp-shipcalc" data-ship-root>${S.ship ? '' : (S.error || loading())}</section>`;
  function mountCalculator() {
    const root = $('[data-ship-root]'); if (!root || !S.ship || !window.DLShip) return;
    S.shipState ||= {};
    window.DLShip.mount(root, { role: 'supplier', t: calcT, money, lang: () => lang, base: '/supplier/shipping', state: S.shipState, storageKey: 'dl_calc_history_supplier',
      data: S.ship, onData: d => { S.ship = d; }, call: (path, o) => api(path, o) });
  }
