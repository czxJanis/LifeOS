/**
 * 极简 docx 生成器：不引入第三方依赖，用 ZIP(Store) 打包 OOXML。
 * 只覆盖简历导出需要的段落 / 标题 / 分隔线能力。
 */
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function dosDateTime(date = new Date()) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

function zipStore(files) {
  const { time, day } = dosDateTime();
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const data = Buffer.from(file.data, 'utf8');
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    chunks.push(local, nameBuf, data);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt16LE(time, 12);
    cd.writeUInt16LE(day, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);

    offset += 30 + nameBuf.length + data.length;
  }

  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...chunks, centralBuf, end]);
}

const esc = (s) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function paragraph(text, opts = {}) {
  const { bold = false, size = 21, color = '1A1C1F', align = 'left', spaceAfter = 60, spaceBefore = 0, line = 300 } = opts;
  const runProps = `<w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/><w:color w:val="${color}"/></w:rPr>`;
  return `<w:p><w:pPr><w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}" w:line="${line}" w:lineRule="auto"/><w:jc w:val="${align}"/></w:pPr><w:r>${runProps}<w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
}

function sectionTitle(text) {
  return `<w:p><w:pPr><w:spacing w:before="240" w:after="80"/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="D9D3C7"/></w:pBdr></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="24"/><w:color w:val="17695B"/></w:rPr><w:t>${esc(text)}</w:t></w:r></w:p>`;
}

function bullet(text) {
  return paragraph(`· ${text}`, { size: 19, color: '3D4148', spaceAfter: 40, line: 280 });
}

export function buildResumeDocx(career) {
  const p = career.profile || {};
  const body = [];
  body.push(paragraph(p.name || '简历', { bold: true, size: 44, align: 'center', spaceAfter: 40 }));
  const contacts = [p.phone, p.email, p.location, p.birthYear ? `${p.birthYear} 年生` : ''].filter(Boolean).join('　|　');
  if (contacts) body.push(paragraph(contacts, { size: 18, color: '6B7176', align: 'center', spaceAfter: 120 }));
  if (p.headline) body.push(paragraph(p.headline, { size: 20, color: '17695B', align: 'center', spaceAfter: 160 }));

  if (p.summary) {
    body.push(sectionTitle('个人简介'));
    body.push(paragraph(p.summary, { size: 19 }));
  }
  if ((p.skills || []).length) {
    body.push(sectionTitle('专业技能'));
    for (const skill of p.skills) body.push(bullet(skill));
  }

  if ((career.experiences || []).length) {
    body.push(sectionTitle('工作经历'));
    for (const exp of career.experiences) {
      body.push(paragraph(`${exp.company}${exp.department ? ` · ${exp.department}` : ''}${exp.role ? ` · ${exp.role}` : ''}`, { bold: true, size: 21, spaceAfter: 30 }));
      body.push(paragraph(exp.period || [exp.start, exp.current ? '至今' : exp.end].filter(Boolean).join(' — '), { size: 17, color: '83898F', spaceAfter: 50 }));
      for (const line of exp.highlights || []) body.push(bullet(line));
      if (exp.note) body.push(paragraph(exp.note, { size: 18, color: '6B7176' }));
    }
  }

  if ((career.education || []).length) {
    body.push(sectionTitle('教育背景'));
    for (const edu of career.education) {
      body.push(paragraph(`${edu.school}${edu.major ? ` · ${edu.major}` : ''}${edu.degree ? ` · ${edu.degree}` : ''}`, { bold: true, size: 21, spaceAfter: 30 }));
      if (edu.period) body.push(paragraph(edu.period, { size: 17, color: '83898F', spaceAfter: 50 }));
      for (const line of edu.highlights || []) body.push(bullet(line));
    }
  }

  if ((p.links || []).length) {
    body.push(sectionTitle('作品与链接'));
    for (const link of p.links) body.push(bullet(link));
  }
  body.push(paragraph(`导出于 ${new Date().toLocaleDateString('zh-CN')}`, { size: 16, color: 'A8ADB2', align: 'center', spaceBefore: 300 }));

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Segoe UI" w:eastAsia="Microsoft YaHei" w:hAnsi="Segoe UI"/><w:sz w:val="21"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:line="300" w:lineRule="auto"/></w:pPr></w:style>
</w:styles>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  return zipStore([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/_rels/document.xml.rels', data: docRels },
    { name: 'word/styles.xml', data: stylesXml },
  ]);
}
