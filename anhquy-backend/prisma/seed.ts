import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🧹 Đang dọn dẹp toàn bộ dữ liệu cũ trong Database theo thứ tự chuẩn...');

  // 1. Xóa các bảng phụ thuộc nhiều khóa ngoại nhất trước (Bảng con)
  await prisma.violations.deleteMany({});
  await prisma.audit_Logs.deleteMany({});
  await prisma.user_Excluded_Standards.deleteMany({});
  await prisma.documents.deleteMany({});
  
  // 2. Xóa các bảng liên trung gian và danh mục cấp trung
  await prisma.category_Standards.deleteMany({});
  await prisma.suppliers.deleteMany({});
  
  // 3. Xóa các bảng tiêu chuẩn và danh mục gốc
  await prisma.standards.deleteMany({});
  await prisma.standard_Groups.deleteMany({});
  await prisma.categories.deleteMany({});

  // 4. Xóa phân quyền và người dùng
  await prisma.role_Permissions.deleteMany({});
  await prisma.users.deleteMany({});
  await prisma.roles.deleteMany({});
  await prisma.permissions.deleteMany({});

  // 5. Xóa cấu hình và ngưỡng rủi ro hệ thống
  await prisma.system_Configs.deleteMany({});
  await prisma.risk_Thresholds.deleteMany({});

  console.log('✨ Đã làm sạch toàn bộ Database thành công! Bắt đầu nạp dữ liệu mẫu mới...');
  console.log('🚀 Bắt đầu nạp toàn bộ dữ liệu mẫu (Master Data) vào SQL Server...');

  // =================================================================
  // 1. NẠP VAI TRÒ (ROLES)
  // =================================================================
  const adminRole = await prisma.roles.upsert({
    where: { role_name: 'Admin' },
    update: { description: 'Quản trị viên' },
    create: { role_name: 'Admin', description: 'Quản trị viên' },
  });

  const managerRole = await prisma.roles.upsert({
    where: { role_name: 'Manager' },
    update: { description: 'Quản lý' },
    create: { role_name: 'Manager', description: 'Quản lý' },
  });

  const userRole = await prisma.roles.upsert({
    where: { role_name: 'User' },
    update: { description: 'Nhân viên' },
    create: { role_name: 'User', description: 'Nhân viên' },
  });
  console.log('✅ 1. Đã nạp 3 Vai trò: Quản trị viên, Quản lý, Nhân viên.');

  // =================================================================
  // 2. NẠP ĐẦY ĐỦ QUYỀN HẠN (PERMISSIONS) & PHÂN QUYỀN (ROLE_PERMISSIONS)
  // =================================================================
  const permissionsData = [
    // Nhóm Tài liệu & Kiểm toán AI
    { permission_code: 'VIEW_DOC', permission_name: 'Xem danh sách và chi tiết hợp đồng' },
    { permission_code: 'UPLOAD_DOC', permission_name: 'Tải lên hợp đồng mới' },
    { permission_code: 'DELETE_DOC', permission_name: 'Xóa hợp đồng khỏi hệ thống' },
    { permission_code: 'RUN_AI_AUDIT', permission_name: 'Kích hoạt AI rà soát hợp đồng' },

    // Nhóm Vi phạm & Báo cáo
    { permission_code: 'VIEW_VIOLATION', permission_name: 'Xem danh sách cảnh báo vi phạm' },
    { permission_code: 'APPROVE_VIOLATION', permission_name: 'Phê duyệt hoặc từ chối lỗi vi phạm (Tính điểm rủi ro)' },
    { permission_code: 'EXPORT_REPORT', permission_name: 'Xuất báo cáo kiểm toán (PDF/Excel)' },

    // Nhóm Quản lý Nhà cung ứng (Suppliers)
    { permission_code: 'VIEW_SUPPLIER', permission_name: 'Xem danh sách và hồ sơ nhà cung ứng' },
    { permission_code: 'CREATE_SUPPLIER', permission_name: 'Thêm mới nhà cung ứng' },
    { permission_code: 'EDIT_SUPPLIER', permission_name: 'Chỉnh sửa thông tin nhà cung ứng' },
    { permission_code: 'DELETE_SUPPLIER', permission_name: 'Xóa nhà cung ứng' },

    // Nhóm Quản lý Tiêu chuẩn & Danh mục
    { permission_code: 'VIEW_STANDARD', permission_name: 'Xem bộ tiêu chuẩn RBA và Pháp luật' },
    { permission_code: 'CREATE_CUSTOM_STANDARD', permission_name: 'Tạo tiêu chuẩn riêng và tùy chỉnh bật/tắt tiêu chuẩn' },
    { permission_code: 'MANAGE_SYSTEM_STANDARDS', permission_name: 'Quản lý (Thêm/Sửa/Ẩn) bộ tiêu chuẩn gốc hệ thống' },
    { permission_code: 'MANAGE_CATEGORIES', permission_name: 'Quản lý danh mục ngành nghề và loại hợp đồng' },

    // Nhóm Quản trị Hệ thống & Bảo mật
    { permission_code: 'MANAGE_USERS', permission_name: 'Quản lý tài khoản người dùng (Thêm/Khóa/Mở khóa)' },
    { permission_code: 'MANAGE_ROLES', permission_name: 'Quản lý vai trò và phân quyền hệ thống' },
    { permission_code: 'MANAGE_SYSTEM_CONFIGS', permission_name: 'Cấu hình tham số hệ thống và ngưỡng rủi ro' },
    { permission_code: 'VIEW_AUDIT_LOGS', permission_name: 'Xem nhật ký kiểm toán hệ thống (Audit Logs)' },
    { permission_code: 'VIEW_SQA', permission_name: 'Xem trung tâm giám sát chất lượng AI và chẩn đoán SQA' },
  ];

  // Quyền của Quản lý (Manager)
  const managerPermCodes = [
    'VIEW_DOC', 'UPLOAD_DOC', 'DELETE_DOC', 'RUN_AI_AUDIT',
    'VIEW_VIOLATION', 'APPROVE_VIOLATION', 'EXPORT_REPORT',
    'VIEW_SUPPLIER', 'CREATE_SUPPLIER', 'EDIT_SUPPLIER', 'DELETE_SUPPLIER',
    'VIEW_STANDARD', 'CREATE_CUSTOM_STANDARD', 'MANAGE_CATEGORIES',
    'VIEW_AUDIT_LOGS',
  ];

  // Quyền của Nhân viên (User)
  const userPermCodes = [
    'VIEW_DOC', 'UPLOAD_DOC', 'RUN_AI_AUDIT',
    'VIEW_VIOLATION', 'EXPORT_REPORT',
    'VIEW_SUPPLIER', 'CREATE_SUPPLIER',
    'VIEW_STANDARD', 'CREATE_CUSTOM_STANDARD',
  ];

  for (const perm of permissionsData) {
    const savedPerm = await prisma.permissions.upsert({
      where: { permission_code: perm.permission_code },
      update: { permission_name: perm.permission_name },
      create: perm,
    });

    // 1. Admin: Toàn quyền (19/19 quyền)
    await prisma.role_Permissions.upsert({
      where: { role_id_permission_id: { role_id: adminRole.id, permission_id: savedPerm.id } },
      update: {},
      create: { role_id: adminRole.id, permission_id: savedPerm.id },
    });

    // 2. Manager: Quyền quản lý, duyệt lỗi, xuất báo cáo, quản lý nhà cung ứng
    if (managerPermCodes.includes(perm.permission_code)) {
      await prisma.role_Permissions.upsert({
        where: { role_id_permission_id: { role_id: managerRole.id, permission_id: savedPerm.id } },
        update: {},
        create: { role_id: managerRole.id, permission_id: savedPerm.id },
      });
    }

    // 3. User: Quyền nhân viên rà soát, tải tài liệu, xuất báo cáo, tạo tiêu chuẩn riêng
    if (userPermCodes.includes(perm.permission_code)) {
      await prisma.role_Permissions.upsert({
        where: { role_id_permission_id: { role_id: userRole.id, permission_id: savedPerm.id } },
        update: {},
        create: { role_id: userRole.id, permission_id: savedPerm.id },
      });
    }
  }
  console.log('✅ 2. Đã nạp 19 Quyền hạn (Permissions) & gán quyền chi tiết cho 3 Vai trò.');

  // =================================================================
  // 3. NẠP TÀI KHOẢN MẪU (USERS) - Mật khẩu chung: Password@123
  // =================================================================
  const passwordHash = await bcrypt.hash('Password@123', 10);

  await prisma.users.upsert({
    where: { email: 'admin@anhquy.com' },
    update: { full_name: 'Quản trị viên', role_id: adminRole.id },
    create: {
      email: 'admin@anhquy.com',
      password_hash: passwordHash,
      full_name: 'Quản trị viên',
      role_id: adminRole.id,
      is_active: true,
    },
  });

  await prisma.users.upsert({
    where: { email: 'manager@anhquy.com' },
    update: { full_name: 'Quản lý', role_id: managerRole.id },
    create: {
      email: 'manager@anhquy.com',
      password_hash: passwordHash,
      full_name: 'Quản lý',
      role_id: managerRole.id,
      is_active: true,
    },
  });

  await prisma.users.upsert({
    where: { email: 'user@anhquy.com' },
    update: { full_name: 'Nhân viên', role_id: userRole.id },
    create: {
      email: 'user@anhquy.com',
      password_hash: passwordHash,
      full_name: 'Nhân viên',
      role_id: userRole.id,
      is_active: true,
    },
  });
  console.log('✅ 3. Đã nạp 3 Tài khoản mẫu (admin / manager / user @anhquy.com - Pass: Password@123).');

  // =================================================================
  // 4. NẠP 7 NHÓM TIÊU CHUẨN (STANDARD_GROUPS)
  // =================================================================
  const groupsData = [
    {
      group_code: 'GRP-LABOR',
      group_name: 'Lao động',
      description: 'Tiêu chuẩn về độ tuổi, giờ làm việc, tiền lương, phúc lợi, chống cưỡng bức lao động và tự do hiệp hội',
    },
    {
      group_code: 'GRP-OHS',
      group_name: 'An toàn & Sức khỏe',
      description: 'Tiêu chuẩn về PCCC, an toàn điện LOTO, lối thoát hiểm, trang thiết bị bảo hộ (PPE) và vệ sinh y tế',
    },
    {
      group_code: 'GRP-ENV',
      group_name: 'Môi trường',
      description: 'Tiêu chuẩn về giấy phép môi trường, kiểm soát xả thải và quản lý hóa chất/rác thải nguy hại',
    },
    {
      group_code: 'GRP-ETHICS',
      group_name: 'Đạo đức',
      description: 'Tiêu chuẩn về chống hối lộ, tham nhũng, minh bạch nội bộ và khoáng sản xung đột',
    },
    {
      group_code: 'GRP-CONTRACT',
      group_name: 'Pháp lý hợp đồng',
      description: 'Tiêu chuẩn rà soát điều khoản vi phạm pháp luật dân sự, thương mại, phạt vi phạm, chấm dứt hợp đồng và đối chiếu số liệu tài chính',
    },
    {
      group_code: 'GRP-IP',
      group_name: 'Sở hữu trí tuệ',
      description: 'Tiêu chuẩn rà soát rủi ro về quyền tác giả, phần mềm, nhãn hiệu, sáng chế, bí mật kinh doanh và phân định quyền sở hữu trí tuệ phát sinh trong hợp đồng',
    },
    {
      group_code: 'GRP-DATA',
      group_name: 'Bảo vệ dữ liệu cá nhân',
      description: 'Tiêu chuẩn rà soát việc thu thập, sử dụng, lưu trữ, chia sẻ, bảo vệ và xử lý dữ liệu cá nhân trong quan hệ hợp đồng và chuỗi cung ứng',
    },
  ];

  const groupMap: Record<string, number> = {};
  for (const grp of groupsData) {
    const savedGroup = await prisma.standard_Groups.upsert({
      where: { group_code: grp.group_code },
      update: { group_name: grp.group_name, description: grp.description },
      create: grp,
    });
    groupMap[grp.group_code] = savedGroup.id;
  }
  console.log('✅ 4. Đã nạp 7 nhóm Standard_Groups.');

  // =================================================================
  // 5. NẠP 41 TIÊU CHUẨN GỐC HỆ THỐNG SONG NGỮ VI-EN (STANDARDS)
  // Kèm thông tin nguồn pháp lý, điều khoản và link tra cứu chính thống (B2B Standard)
  // =================================================================
  // page_reference chỉ ghi số trang in trên PDF khi đã kiểm tra trực tiếp; không đưa số Điều/Khoản vào trường này.
  // original_quote chỉ chứa trích dẫn đối chiếu được nguyên văn; để trống nếu chưa xác minh được câu chữ nguồn.
  const standardsData = [
{
      group_code: 'GRP-LABOR',
      standard_code: 'RBA-A1.1',
      name: 'Cấm lao động cưỡng bức',
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Không sử dụng lao động cưỡng bức, lệ thuộc, nô lệ hoặc buôn bán người. Không được hạn chế bất hợp lý quyền tự do đi lại; không được giữ, hủy, che giấu hoặc tịch thu giấy tờ tùy thân/di trú, trừ trường hợp pháp luật địa phương yêu cầu và người lao động luôn được tiếp cận giấy tờ. Không yêu cầu người lao động trả phí tuyển dụng; nếu đã thu thì phải hoàn trả.",
        en: "Do not use forced, bonded, slave, or trafficked labor. Do not unreasonably restrict freedom of movement or hold, destroy, conceal, or confiscate identity or immigration documents unless local law requires it and workers always have access to them. Do not charge recruitment fees; repay any such fees paid by workers.",
      }),
      description: 'RBA Code of Conduct v8.0 - Mục A1 (Freely Chosen Employment) & ILO C029, C105',
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "A1 (Prohibition of Forced Labor)",
      page_reference: "Trang 2",
      original_quote: "Forced labor in any form, including but not limited to, bonded (including debt bondage) or indentured labor, involuntary or exploitative prison labor, slavery or trafficking of persons is not permitted. This includes transporting, harboring, recruiting, transferring, or receiving persons by means of threat, force, coercion, abduction or fraud for labor or services. There shall be no unreasonable restrictions on workers’ freedom of movement in the facility in addition to unreasonable restrictions on entering or exiting company- provided facilities including, if applicable, workers’ dormitories or living quarters. As part of the hiring process, all workers must be provided with a written employment agreement in their native language, or in a language the worker can understand, that contains a description of terms and conditions of employment. Foreign migrant workers must receive the employment agreement prior to the worker departing from his or her country of origin and there shall be no substitution or change(s) allowed in the employment agreement upon arrival in the receiving country unless these changes are made to meet local law and provide equal or better terms. All work shall be voluntary, and workers shall be free to leave work at any time or terminate their employment without penalty if reasonable notice is given, which shall be clearly stated in workers’ contracts. Participants shall maintain documentation on all leaving workers. Employers, agents, and sub-agents’ may not hold or otherwise destroy, conceal, or confiscate identity or immigration documents, such as government-issued identification, passports, or work permits. Notwithstanding the foregoing, employers can only hold documentation if necessary to comply with the local law. In this case, at no time shall workers be denied access to their documents. Workers shall not be required to pay employers’ agents or sub-agents’ recruitment fees or other related fees for their employment. If any such fees are found to have been paid by workers, such fees shall be repaid to the worker.",
      official_url: "https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf",
    },
{
      group_code: 'GRP-LABOR',
      standard_code: 'VN-BLLD-D17',
      name: 'Cấm giữ giấy tờ và tiền cọc',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Nghiêm cấm người sử dụng lao động giữ bản chính giấy tờ tùy thân, văn bằng, chứng chỉ của người lao động; nghiêm cấm yêu cầu người lao động thực hiện biện pháp bảo đảm bằng tiền hoặc tài sản khác.',
        en: 'Employers are strictly prohibited from keeping original identity documents, diplomas, or certificates of employees, or requiring employees to provide cash or asset guarantees.',
      }),
      description: 'Bộ luật Lao động 2019 - Điều 17 (phù hợp ILO C029, C105)',
      legal_document_name: 'Bộ luật Lao động 2019 (Luật số 45/2019/QH14)',
      article_reference: 'Điều 17 (Hành vi NSDLĐ không được làm)',
      page_reference: "Trang 7",
      original_quote: 'Điều 17. Hành vi người sử dụng lao động không được làm khi giao kết, thực hiện hợp đồng lao động: 1. Giữ bản chính giấy tờ tùy thân, văn bằng, chứng chỉ của người lao động. 2. Yêu cầu người lao động phải thực hiện biện pháp bảo đảm bằng tiền hoặc tài sản khác cho việc thực hiện hợp đồng lao động. 3. Buộc người lao động thực hiện hợp đồng lao động để trả nợ cho người sử dụng lao động.',
      official_url: 'https://vanban.chinhphu.vn/?pageid=27160&docid=198540',
    },
{
      group_code: 'GRP-LABOR',
      standard_code: 'RBA-A2.1',
      name: 'Tuổi lao động tối thiểu & Bảo vệ lao động trẻ em',
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Không sử dụng lao động trẻ em theo định nghĩa của RBA. Người lao động dưới 18 tuổi không được làm công việc có khả năng gây nguy hại đến sức khỏe hoặc an toàn, bao gồm ca đêm và làm thêm giờ; phải có cơ chế xác minh độ tuổi và quản lý phù hợp đối với lao động học sinh.",
        en: "Do not use child labor as defined by RBA. Workers under 18 must not perform work likely to jeopardize their health or safety, including night shifts and overtime. Implement age-verification mechanisms and appropriate management of student workers.",
      }),
      description: 'RBA Code of Conduct v8.0 - Mục A2 (Young Workers) & ILO C138, C182',
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "A2 (Young Workers)",
      page_reference: "Trang 2",
      original_quote: "Child labor shall not be used in any stage of manufacturing. The term “child” refers to any person under the age of 15, or under the age for completing compulsory education, or under the minimum age for employment in the country, whichever is greatest. Workers under the age of 18 (Young Workers) shall not perform work that is likely to jeopardize their health or safety, including night shifts and overtime. Participants shall ensure proper management of student workers through proper maintenance of student records, rigorous due diligence of educational partners, and protection of students’ rights in accordance with applicable laws and regulations. Participants shall implement an appropriate mechanism to verify the age of workers. The use of legitimate workplace learning programs, which comply with all laws and regulations, is supported. Participants shall provide appropriate support and training to all student workers. In the absence of local law, the wage rate for student workers, interns, and apprentices shall be at least the same wage rate as other entry-level workers performing equal or similar tasks. If child labor is identified, assistance/remediation shall be provided.",
      official_url: "https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf",
    },
{
      group_code: 'GRP-LABOR',
      standard_code: 'VN-BLLD-D145',
      name: 'Tuổi lao động tối thiểu',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Khi sử dụng người chưa đủ 15 tuổi, phải có hợp đồng bằng văn bản với người chưa đủ 15 tuổi và người đại diện hợp pháp; bố trí giờ làm không ảnh hưởng việc học; có giấy khám sức khỏe phù hợp và khám định kỳ ít nhất 6 tháng/lần; bảo đảm điều kiện làm việc phù hợp lứa tuổi. Người từ đủ 13 đến dưới 15 tuổi chỉ được làm công việc nhẹ trong danh mục do Bộ trưởng ban hành. Người dưới 13 tuổi không được làm việc, trừ công việc nghệ thuật, thể dục, thể thao không gây tổn hại và phải được cơ quan chuyên môn về lao động cấp tỉnh đồng ý.",
        en: "For workers under 15, employers must have a written contract with the child and legal representative, schedule work so it does not affect schooling, obtain a suitable health certificate and arrange examinations at least every six months, and provide age-appropriate working conditions. Workers aged 13 to under 15 may only perform light work on the ministerial list. Children under 13 may not work except in non-harmful arts, physical education, or sports work approved by the provincial labor authority.",
      }),
      description: 'Bộ luật Lao động 2019 - Điều 145 (phù hợp ILO C138, C182)',
      legal_document_name: 'Bộ luật Lao động 2019 (Luật số 45/2019/QH14)',
      article_reference: "Điều 145 khoản 1, 2 và 3",
      page_reference: "Trang 53",
      original_quote: "Khoản 1: “Khi sử dụng người chưa đủ 15 tuổi làm việc, người sử dụng lao động phải tuân theo quy định sau đây: a) Phải giao kết hợp đồng lao động bằng văn bản với người chưa đủ 15 tuổi và người đại diện theo pháp luật của người đó; b) Bố trí giờ làm việc không ảnh hưởng đến thời gian học tập của người chưa đủ 15 tuổi; c) Phải có giấy khám sức khỏe của cơ sở khám bệnh, chữa bệnh có thẩm quyền xác nhận sức khỏe của người chưa đủ 15 tuổi phù hợp với công việc và tổ chức kiểm tra sức khỏe định kỳ ít nhất một lần trong 06 tháng; d) Bảo đảm điều kiện làm việc, an toàn, vệ sinh lao động phù hợp với lứa tuổi.”\n\nKhoản 2: “Người sử dụng lao động chỉ được tuyển dụng và sử dụng người từ đủ 13 tuổi đến chưa đủ 15 tuổi làm các công việc nhẹ theo danh mục do Bộ trưởng Bộ Lao động - Thương binh và Xã hội ban hành.”\n\nKhoản 3: “Người sử dụng lao động không được tuyển dụng và sử dụng người chưa đủ 13 tuổi làm việc, trừ các công việc nghệ thuật, thể dục, thể thao nhưng không làm tổn hại đến sự phát triển thể lực, trí lực, nhân cách của người chưa đủ 13 tuổi và phải có sự đồng ý của cơ quan chuyên môn về lao động thuộc Ủy ban nhân dân cấp tỉnh.”",
      official_url: 'https://vanban.chinhphu.vn/?pageid=27160&docid=198540',
    },
{
      group_code: 'GRP-LABOR',
      standard_code: 'RBA-A3.1',
      name: 'Khung giờ làm việc tối đa',
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Tổng thời gian làm việc bao gồm cả làm thêm giờ không được vượt quá 60 giờ/tuần. Bắt buộc người lao động phải có ít nhất 1 ngày nghỉ (24 giờ liên tục) sau mỗi 7 ngày làm việc.',
        en: 'Total working hours including overtime shall not exceed 60 hours per week. Workers must be allowed at least one day off (24 consecutive hours) every 7 days.',
      }),
      description: 'RBA Code of Conduct v8.0 - Mục A3 (Working Hours)',
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "A3 (Working Hours)",
      page_reference: "Trang 4",
      original_quote: "Working hours shall not exceed the maximum set by local law. Further, a workweek shall not be more than 60 hours per week, including overtime, except in emergency or unusual situations. All overtime shall be voluntary. Workers shall be allowed at least one day off every seven days.",
      official_url: "https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf",
    },
{
      group_code: 'GRP-LABOR',
      standard_code: 'VN-BLLD-D105',
      name: 'Giờ làm việc bình thường',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Thời giờ làm việc bình thường không quá 08 giờ/ngày và không quá 48 giờ/tuần. Nhà nước khuyến khích người sử dụng lao động áp dụng tuần làm việc 40 giờ.',
        en: 'Normal working hours shall not exceed 08 hours per day and 48 hours per week. The State encourages employers to implement a 40-hour workweek.',
      }),
      description: 'Bộ luật Lao động 2019 - Điều 105',
      legal_document_name: 'Bộ luật Lao động 2019 (Luật số 45/2019/QH14)',
      article_reference: "Điều 105 khoản 1, 2 và 3",
      page_reference: "Trang 39",
      original_quote: 'Điều 105. Thời giờ làm việc bình thường: 1. Thời giờ làm việc bình thường không quá 08 giờ trong 01 ngày và không quá 48 giờ trong 01 tuần. 2. Người sử dụng lao động có quyền quy định thời giờ làm việc theo ngày hoặc tuần nhưng phải thông báo cho người lao động biết; trường hợp theo tuần thì thời giờ làm việc bình thường không quá 10 giờ trong 01 ngày và không quá 48 giờ trong 01 tuần. 3. Nhà nước khuyến khích người sử dụng lao động thực hiện tuần làm việc 40 giờ đối với người lao động.',
      official_url: 'https://vanban.chinhphu.vn/?pageid=27160&docid=198540',
    },
{
      group_code: 'GRP-LABOR',
      standard_code: 'VN-BLLD-D107',
      name: 'Giới hạn giờ làm thêm',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Làm thêm giờ phải dựa trên sự đồng ý tự nguyện của người lao động. Tổng số giờ làm thêm không quá 50% số giờ làm việc bình thường/ngày, không quá 40 giờ/tháng và không quá 200 giờ/năm (ngành đặc thù không quá 300 giờ/năm).',
        en: 'Overtime work requires voluntary employee consent. Overtime shall not exceed 50% of normal daily hours, 40 hours per month, and 200 hours per year (300 hours per year for specific regulated industries).',
      }),
      description: 'Bộ luật Lao động 2019 - Điều 107',
      legal_document_name: 'Bộ luật Lao động 2019 (Luật số 45/2019/QH14)',
      article_reference: "Điều 107 khoản 2 và 3",
      page_reference: "Trang 40",
      original_quote: '2. Người sử dụng lao động được sử dụng người lao động làm thêm giờ khi đáp ứng đầy đủ các yêu cầu sau đây: a) Phải được sự đồng ý của người lao động; b) Bảo đảm số giờ làm thêm của người lao động không quá 50% số giờ làm việc bình thường trong 01 ngày; trường hợp áp dụng quy định thời giờ làm việc bình thường theo tuần thì tổng số giờ làm việc bình thường và số giờ làm thêm không quá 12 giờ trong 01 ngày; không quá 40 giờ trong 01 tháng; c) Bảo đảm số giờ làm thêm của người lao động không quá 200 giờ trong 01 năm, trừ trường hợp quy định tại khoản 3 Điều này.',
      official_url: 'https://vanban.chinhphu.vn/?pageid=27160&docid=198540',
    },
{
      group_code: 'GRP-LABOR',
      standard_code: 'RBA-A4.1',
      name: 'Tiền lương và phúc lợi',
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Chi trả tiền lương đúng hạn, đảm bảo không thấp hơn mức lương tối thiểu luật định và thanh toán đầy đủ phụ cấp làm thêm giờ. Tuyệt đối cấm phạt tiền bằng hình thức trừ lương nhân viên.',
        en: 'Wages must be paid on time, meeting at least the legal minimum wage, including full overtime premiums. Disciplinary wage deductions are strictly prohibited.',
      }),
      description: 'RBA Code of Conduct v8.0 - Mục A4 (Wages and Benefits)',
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "A4 (Wages and Benefits)",
      page_reference: "Trang 4",
      original_quote: "Compensation paid to workers shall comply with all applicable wage laws, including those relating to minimum wages, overtime hours and legally mandated benefits. All workers shall receive equal pay for equal work and qualification. Workers shall be compensated for overtime at pay rates greater than regular hourly rates. Deductions from wages as a disciplinary measure shall not be permitted. For each pay period, workers shall be provided with a timely and understandable wage statement that includes sufficient information to verify accurate compensation for work performed. All use of temporary, dispatch and outsourced labor shall be within the limits of the local law.",
      official_url: "https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf",
    },
{
      group_code: 'GRP-LABOR',
      standard_code: 'VN-BLLD-D90',
      name: 'Tiền lương và đóng bảo hiểm bắt buộc',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Tiền lương thỏa thuận không được thấp hơn mức lương tối thiểu vùng do Chính phủ công bố. Doanh nghiệp và người lao động có nghĩa vụ tham gia và trích nộp đầy đủ, đúng hạn BHXH, BHYT, BHTN theo luật định.',
        en: 'Agreed wages must not be lower than the regional minimum wage announced by the Government. Enterprises and employees must fully and timely contribute to mandatory Social, Health, and Unemployment Insurance.',
      }),
      description: "Bộ luật Lao động 2019 - tiền lương và trách nhiệm tham gia bảo hiểm xã hội, bảo hiểm y tế, bảo hiểm thất nghiệp theo pháp luật có liên quan; không gộp Luật Bảo hiểm xã hội vào tên nguồn khi URL chỉ dẫn tới Bộ luật Lao động.",
      legal_document_name: "Bộ luật Lao động 2019 (Luật số 45/2019/QH14)",
      article_reference: "Điều 90, 91 và 168 Bộ luật Lao động 2019",
      page_reference: "Trang 35; Trang 60",
      original_quote: "Điều 90: “1. Tiền lương là số tiền mà người sử dụng lao động trả cho người lao động theo thỏa thuận để thực hiện công việc, bao gồm mức lương theo công việc hoặc chức danh, phụ cấp lương và các khoản bổ sung khác; 2. Mức lương theo công việc hoặc chức danh không được thấp hơn mức lương tối thiểu; 3. Người sử dụng lao động phải bảo đảm trả lương bình đẳng, không phân biệt giới tính đối với người lao động làm công việc có giá trị như nhau.”\n\nĐiều 91: “1. Mức lương tối thiểu là mức lương thấp nhất được trả cho người lao động làm công việc giản đơn nhất trong điều kiện lao động bình thường nhằm bảo đảm mức sống tối thiểu của người lao động và gia đình họ, phù hợp với điều kiện phát triển kinh tế - xã hội; 2. Mức lương tối thiểu được xác định theo vùng, ấn định theo tháng, giờ; 3. Mức lương tối thiểu được điều chỉnh dựa trên mức sống tối thiểu của người lao động và gia đình họ; tương quan giữa mức lương tối thiểu và mức lương trên thị trường; chỉ số giá tiêu dùng, tốc độ tăng trưởng kinh tế; quan hệ cung, cầu lao động; việc làm và thất nghiệp; năng suất lao động; khả năng chi trả của doanh nghiệp; 4. Chính phủ quy định chi tiết Điều này; quyết định và công bố mức lương tối thiểu trên cơ sở khuyến nghị của Hội đồng tiền lương quốc gia.”\n\nĐiều 168: “1. Người sử dụng lao động, người lao động phải tham gia bảo hiểm xã hội bắt buộc, bảo hiểm y tế, bảo hiểm thất nghiệp; người lao động được hưởng các chế độ theo quy định của pháp luật về bảo hiểm xã hội, bảo hiểm y tế và bảo hiểm thất nghiệp. Khuyến khích người sử dụng lao động, người lao động tham gia các hình thức bảo hiểm khác đối với người lao động; 2. Trong thời gian người lao động nghỉ việc để hưởng chế độ bảo hiểm xã hội, người sử dụng lao động không phải trả lương cho người lao động, trừ trường hợp hai bên có thỏa thuận khác; 3. Đối với người lao động không thuộc đối tượng tham gia bảo hiểm xã hội bắt buộc, bảo hiểm y tế, bảo hiểm thất nghiệp thì người sử dụng lao động có trách nhiệm chi trả thêm cùng lúc với kỳ trả lương một khoản tiền cho người lao động tương đương với mức người sử dụng lao động đóng bảo hiểm xã hội bắt buộc, bảo hiểm y tế, bảo hiểm thất nghiệp cho người lao động theo quy định của pháp luật về bảo hiểm xã hội, bảo hiểm y tế, bảo hiểm thất nghiệp.”",
      official_url: 'https://vanban.chinhphu.vn/?pageid=27160&docid=198540',
    },
{
      group_code: 'GRP-LABOR',
      standard_code: 'RBA-A5.1',
      name: 'Đối xử nhân đạo và chống bạo lực nơi làm việc',
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Nghiêm cấm mọi hành vi đối xử hà khắc, vô nhân đạo đối với người lao động bao gồm bạo lực, bạo lực trên cơ sở giới, quấy rối tình dục, lạm dụng tình dục, trừng phạt thân thể, ép buộc về tinh thần hoặc thể chất, hoặc lăng mạ bằng lời nói; nghiêm cấm đe dọa thực hiện bất kỳ hành vi nào nêu trên.',
        en: 'There is to be no harsh or inhumane treatment including violence, gender-based violence, sexual harassment, sexual abuse, corporal punishment, mental or physical coercion, or verbal abuse of workers; nor is there to be the threat of any such treatment.',
      }),
      description: 'RBA Code of Conduct v8.0 - Mục A5 (Humane Treatment)',
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "A5 (Non-Discrimination/Non-Harassment/Humane Treatment)",
      page_reference: "Trang 3",
      original_quote: "There shall be no harsh or inhumane treatment including violence, gender-based violence, sexual harassment, sexual abuse, corporal punishment, mental or physical coercion, bullying, public shaming, or verbal abuse of workers; nor is there to be the threat of any such treatment.",
      official_url: "https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf",
    },
{
      group_code: 'GRP-LABOR',
      standard_code: 'RBA-A6.1',
      name: "Quyền tự do hiệp hội và thương lượng tập thể",
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Tôn trọng quyền của người lao động được thành lập và gia nhập tổ chức công đoàn do mình lựa chọn, thương lượng tập thể, hội họp hòa bình hoặc không tham gia các hoạt động đó; bảo đảm người lao động và đại diện có thể trao đổi với quản lý mà không bị phân biệt đối xử, đe dọa hoặc trả đũa. Trường hợp pháp luật hạn chế quyền này, người lao động được tham gia các hình thức đại diện hợp pháp thay thế theo quy định áp dụng.",
        en: "Respect workers’ rights to form and join trade unions of their choosing, bargain collectively, assemble peacefully, or refrain from such activities. Workers and their representatives must be able to communicate with management without discrimination, intimidation, or retaliation. Where local law restricts these rights, workers must be allowed lawful alternative forms of representation.",
      }),
      description: "RBA Code of Conduct v8.0 - Mục A6 (Freedom of Association and Collective Bargaining)",
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "A6 (Freedom of Association and Collective Bargaining)",
      page_reference: "Trang 3",
      original_quote: "Workers and/or their representatives shall be able to openly communicate and share ideas and concerns with management regarding working conditions and management practices without fear of discrimination, reprisal, intimidation, or harassment. In alignment with these principles, participants shall respect the right of all workers to form and join trade unions of their own choosing, to bargain collectively, and to engage in peaceful assembly as well as respect the right of workers to refrain from such activities. Where the right of freedom of association and collective bargaining is restricted by applicable laws and regulations, workers shall be allowed to elect and join alternate lawful forms of worker representations.",
      official_url: "https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf",
    },
{
      group_code: 'GRP-LABOR',
      standard_code: "RBA-A5.2",
      name: "Không phân biệt đối xử và không quấy rối",
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Không phân biệt đối xử hoặc quấy rối người lao động trong tuyển dụng và việc làm dựa trên các căn cứ được RBA liệt kê, bao gồm chủng tộc, màu da, tuổi, giới tính, xu hướng tính dục, bản dạng giới, nguồn gốc dân tộc, khuyết tật, thai sản, tôn giáo, quan điểm chính trị, tư cách thành viên công đoàn và tình trạng hôn nhân.",
        en: "Do not discriminate against or harass workers in hiring or employment on the grounds listed by RBA, including race, color, age, gender, sexual orientation, gender identity, ethnicity, disability, pregnancy, religion, political affiliation, union membership, and marital status.",
      }),
      description: "RBA Code of Conduct v8.0 - Mục A5 (Non-Discrimination/Non-Harassment/Humane Treatment), phần về phân biệt đối xử và quấy rối",
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "A5 (Non-Discrimination/Non-Harassment/Humane Treatment)",
      page_reference: "Trang 3",
      original_quote: "Companies shall not engage in discrimination or harassment based on race, color, age, gender, sexual orientation, gender identity or expression, ethnicity or national origin, disability, pregnancy, religion, political affiliation, union membership, covered veteran status, protected genetic information or marital status in hiring and employment practices such as wages, promotions, rewards, and access to training.",
      official_url: "https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf",
    },
{
      group_code: 'GRP-OHS',
      standard_code: 'RBA-B1.1',
      name: 'An toàn lao động & Kiểm soát rủi ro nghề nghiệp',
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Nhận diện, đánh giá và kiểm soát các mối nguy an toàn lao động (điện, cơ khí, áp suất, nhiệt độ, hóa chất, vật rơi, ngã cao) theo tháp kiểm soát rủi ro. Trang bị đầy đủ giải pháp bảo vệ kỹ thuật và cấp phát miễn phí trang thiết bị bảo hộ lao động cá nhân (PPE) đạt chuẩn.',
        en: 'Identify, evaluate, and mitigate worker exposure to safety hazards (electrical, mechanical, pressure, thermal, chemical, falling hazards) using the Hierarchy of Controls. Provide engineered safeguards and free personal protective equipment (PPE) meeting technical standards.',
      }),
      description: 'RBA Code of Conduct v8.0 - Mục B1 (Occupational Safety)',
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "B1 (Occupational Health and Safety)",
      page_reference: "Trang 4",
      original_quote: "Worker potential for exposure to health and safety hazards (chemical, electrical and other energy sources, fire, vehicles, and fall hazards, etc.) shall be identified and assessed, mitigated using the Hierarchy of Controls. Where hazards cannot be adequately controlled by these means, workers shall be provided with appropriate, well-maintained, personal protective equipment, and educational materials about risks to them associated with these hazards.",
      official_url: "https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf",
    },
{
      group_code: 'GRP-OHS',
      standard_code: 'RBA-B2.1',
      name: 'Ứng phó tình huống khẩn cấp & Lối thoát hiểm',
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Xây dựng phương án ứng phó khẩn cấp; trang bị hệ thống phát hiện và chữa cháy phù hợp. Lối thoát nạn và cửa thoát hiểm phải luôn thông thoáng, có đèn chỉ dẫn sự cố và tuyệt đối không bao giờ được khóa hoặc có chướng ngại vật từ bên trong. Tổ chức diễn tập định kỳ cho người lao động.',
        en: 'Develop emergency response procedures; install appropriate fire detection and suppression systems. Emergency exit doors and egress routes must remain unobstructed and unlocked from the inside at all times, with illuminated signs. Conduct periodic evacuation drills for all workers.',
      }),
      description: 'RBA Code of Conduct v8.0 - Mục B2 (Emergency Preparedness)',
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "B2 (Emergency Preparedness)",
      page_reference: "Trang 4",
      original_quote: "Potential emergency situations and events shall be identified and assessed, and their impact minimized by implementing emergency plans and response procedures including emergency reporting, employee notification and evacuation procedures, worker training, and drills. Emergency drills shall be executed at least annually or as required by local law, whichever is more stringent. Emergency plans shall also include appropriate fire detection and suppression equipment, clear and unobstructed egress, adequate exit facilities, contact information for emergency responders, and recovery plans.",
      official_url: "https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf",
    },
{
      group_code: 'GRP-OHS',
      standard_code: "VN-PCCC-D17",
      name: 'Thẩm duyệt thiết kế và nghiệm thu PCCC cơ sở',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Dự án, công trình, nhà xưởng sản xuất thuộc diện quy định bắt buộc phải có văn bản thẩm định hoặc thẩm duyệt thiết kế và văn bản chấp thuận kết quả nghiệm thu về phòng cháy và chữa cháy của cơ quan có thẩm quyền trước khi đưa vào hoạt động hoặc sử dụng. Nghiêm cấm đưa công trình vào khai thác khi chưa được nghiệm thu PCCC theo luật định.',
        en: 'Regulated projects, facilities, and manufacturing plants must obtain fire safety design appraisal or approval and written acceptance approval from competent authorities prior to commissioning or operation. Operating facilities without mandatory fire safety acceptance is strictly prohibited.',
      }),
      description: "Luật Phòng cháy, chữa cháy và cứu nạn, cứu hộ 2024 - Điều 16, 17 và 18: yêu cầu thiết kế, thẩm định thiết kế, nghiệm thu và kiểm tra nghiệm thu",
      legal_document_name: "Luật Phòng cháy, chữa cháy và cứu nạn, cứu hộ 2024 (Luật số 55/2024/QH15)",
      article_reference: "Điều 16, 17 và 18",
      page_reference: "Trang 35-39",
      original_quote: "Điều 17 khoản 3: Chủ đầu tư, chủ sở hữu công trình, chủ phương tiện giao thông chỉ được tổ chức thi công xây dựng, cải tạo công trình, hạng mục công trình và sản xuất, lắp ráp, đóng mới, hoán cải phương tiện giao thông thuộc diện phải thẩm định thiết kế về phòng cháy và chữa cháy khi có văn bản thẩm định thiết kế về phòng cháy và chữa cháy của cơ quan quản lý chuyên ngành.\n\nĐiều 18 khoản 4: Công trình, phương tiện giao thông thuộc diện phải thẩm định thiết kế về phòng cháy và chữa cháy sau khi tổ chức nghiệm thu về phòng cháy và chữa cháy phải được cơ quan quản lý chuyên ngành kiểm tra công tác nghiệm thu về phòng cháy và chữa cháy; chỉ được đưa công trình, phần công trình, hạng mục công trình, phương tiện giao thông vào khai thác, sử dụng sau khi được cơ quan quản lý chuyên ngành chấp thuận kết quả nghiệm thu về phòng cháy và chữa cháy.",
      official_url: "https://vanban.chinhphu.vn/?classid=1&docid=212483&orggroupid=1&pageid=27160",
    },
{
      group_code: 'GRP-OHS',
      standard_code: 'VN-ATLD-LOTO',
      name: 'An toàn cô lập và khóa nguồn năng lượng nguy hiểm (LOTO)',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Phải xây dựng và tuân thủ nghiêm ngặt quy trình cô lập nguồn năng lượng nguy hiểm (điện, cơ khí, áp suất, nhiệt độ, hóa chất); thực hiện khóa và treo biển cảnh báo tại các thiết bị đóng cắt trước khi bảo dưỡng, sửa chữa, vệ sinh máy móc. Bắt buộc kiểm tra, xác nhận triệt tiêu hoàn toàn năng lượng dư và trạng thái an toàn trước khi thao tác; nghiêm cấm tự ý bỏ qua quy trình an toàn điện hoặc đóng nguồn năng lượng khi đang có người làm việc.',
        en: 'Establish and strictly comply with hazardous energy isolation procedures (electrical, mechanical, pressure, thermal, chemical); implement locking and danger warning tags at isolating devices prior to maintenance, repair, or cleaning. Verification of zero energy state is mandatory before commencing work; arbitrarily bypassing electrical safety procedures or re-energizing while personnel are working is strictly prohibited.',
      }),
      description: "Tiêu chí kiểm soát nội bộ LOTO. Luật An toàn, vệ sinh lao động 2015 là cơ sở nghĩa vụ chung về bảo đảm an toàn; không khẳng định luật hoặc QCVN 01:2020/BCT quy định nguyên văn quy trình LOTO.",
      legal_document_name: "Luật An toàn, vệ sinh lao động 2015 (Luật số 84/2015/QH13)",
      article_reference: "Điều 16 Khoản 1, 2, 3 và 6",
      page_reference: "Trang 12",
      original_quote: "Điều 16 (Trách nhiệm của người sử dụng lao động): 1. Bảo đảm nơi làm việc phải đạt yêu cầu về không gian, độ thoáng, bụi, hơi, khí độc, phóng xạ, điện từ trường, nóng, ẩm, ồn, rung, các yếu tố nguy hiểm, yếu tố có hại khác được quy định tại các quy chuẩn kỹ thuật liên quan và định kỳ kiểm tra, đo lường các yếu tố đó; bảo đảm có đủ buồng tắm, buồng vệ sinh phù hợp tại nơi làm việc theo quy định của Bộ trưởng Bộ Y tế; 2. Bảo đảm máy, thiết bị, vật tư, chất được sử dụng, vận hành, bảo trì, bảo quản tại nơi làm việc theo quy chuẩn kỹ thuật về an toàn, vệ sinh lao động, hoặc đạt các tiêu chuẩn kỹ thuật về an toàn, vệ sinh lao động đã được công bố, áp dụng và theo nội quy, quy trình bảo đảm an toàn, vệ sinh lao động tại nơi làm việc; 3. Trang cấp đầy đủ cho người lao động các phương tiện bảo vệ cá nhân khi thực hiện công việc có yếu tố nguy hiểm, yếu tố có hại; trang bị các thiết bị an toàn, vệ sinh lao động tại nơi làm việc; 6. Phải có biển cảnh báo, bảng chỉ dẫn bằng tiếng Việt và ngôn ngũ phổ biến của người lao động về an toàn, vệ sinh lao động đối với máy, thiết bị, vật tư và chất có yêu cầu nghiêm ngặt về an toàn, vệ sinh lao động tại nơi làm việc, nơi lưu giữ, bảo quản, sử dụng và đặt ở vị trí dễ đọc, dễ thấy.",
      official_url: "https://vanban.chinhphu.vn/?classid=1&docid=180606&pageid=27160",
    },
{
      group_code: 'GRP-OHS',
      standard_code: 'RBA-B4.1',
      name: 'Kiểm soát vệ sinh lao động và phơi nhiễm nghề nghiệp',
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Nhận diện, đánh giá và kiểm soát phơi nhiễm của người lao động với tác nhân hóa học, sinh học và vật lý theo thứ bậc kiểm soát. Duy trì giám sát có hệ thống môi trường làm việc và sức khỏe người lao động; cung cấp phương tiện bảo vệ cá nhân phù hợp, được bảo dưỡng tốt và miễn phí khi không thể kiểm soát đầy đủ mối nguy bằng biện pháp khác.',
        en: 'Identify, evaluate, and control worker exposure to chemical, biological, and physical agents using the Hierarchy of Controls. Maintain systematic monitoring of workplace conditions and worker health; provide appropriate, well-maintained PPE free of charge when hazards cannot otherwise be adequately controlled.',
      }),
      description: 'RBA Code of Conduct v8.0 - Mục B4 (Industrial Hygiene)',
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: 'B4 (Industrial Hygiene)',
      page_reference: "Trang 4-5",
      original_quote: "Worker exposure to chemical, biological, and physical agents shall be identified, evaluated, and controlled according to the Hierarchy of Controls. When hazards cannot be adequately controlled, workers shall be provided with and use appropriate, well-maintained personal protective equipment free of charge. Participants shall provide workers with safe and healthy working environments, which shall be maintained through ongoing, systematic monitoring of workers’ health and working environments.",
      official_url: 'https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf',
    },
{
      group_code: 'GRP-OHS',
      standard_code: "RBA-B7.1",
      name: "Vệ sinh sinh hoạt, nước uống và nơi ở",
      jurisdiction: 'Global',
      priority_level: 2,
      content_i18n: JSON.stringify({
        vi: 'Cung cấp đủ nước uống sạch miễn phí và khu vực nhà vệ sinh sạch sẽ, hợp chuẩn; không được giới hạn bất hợp lý về thời gian hoặc số lần sử dụng nhà vệ sinh của người lao động.',
        en: 'Provide free potable water and clean, compliant restroom facilities; unreasonable restrictions on time or frequency of restroom use are prohibited.',
      }),
      description: "RBA Code of Conduct v8.0 - Mục B7 (Sanitation, Food, and Housing)",
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "B7 (Sanitation, Food, and Housing)",
      page_reference: "Trang 5",
      original_quote: "Workers shall be provided with ready access to clean toilet facilities, potable water and sanitary food preparation, storage, and eating facilities. Worker dormitories provided by the Participant or a labor agent shall be maintained to be clean and safe, and provided with appropriate emergency egress, hot water for bathing and showering, adequate lighting, and adequate conditioned ventilation, individually secured accommodations for storing personal and valuable items, and reasonable personal space along with reasonable entry and exit privileges.",
      official_url: 'https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf',
    },
{
      group_code: 'GRP-OHS',
      standard_code: "RBA-B3.1",
      name: "Quản lý tai nạn lao động và bệnh nghề nghiệp",
      jurisdiction: 'Global',
      priority_level: 2,
      content_i18n: JSON.stringify({
        vi: "Thiết lập quy trình và hệ thống để phòng ngừa, quản lý, theo dõi và báo cáo tai nạn lao động, bệnh nghề nghiệp; khuyến khích báo cáo, phân loại và ghi nhận vụ việc, cung cấp điều trị cần thiết, điều tra nguyên nhân, thực hiện hành động khắc phục và hỗ trợ người lao động trở lại làm việc. Cho phép người lao động rời khỏi tình huống nguy hiểm cận kề mà không bị trả đũa.",
        en: "Establish procedures and systems to prevent, manage, track, and report occupational injuries and illnesses; encourage reporting, classify and record cases, provide necessary treatment, investigate causes, implement corrective actions, and facilitate return to work. Allow workers to remove themselves from imminent harm without retaliation.",
      }),
      description: "RBA Code of Conduct v8.0 - Mục B3 (Occupational Injury and Illness)",
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "B3 (Occupational Injury and Illness)",
      page_reference: "Trang 4",
      original_quote: "Procedures and systems shall be in place to prevent, manage, track and report occupational injuries and illnesses, including provisions to encourage worker reporting, classify and record injury and illness cases, provide necessary medical treatment, investigate cases and implement corrective actions to eliminate their causes, and facilitate the return of workers to work. Participants shall allow workers to remove themselves from imminent harm, and not return until the situation is mitigated, without fear of retaliation.",
      official_url: "https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf",
    },
{
      group_code: 'GRP-ENV',
      standard_code: "RBA-C3.1",
      name: "Quản lý hóa chất, chất thải và vật liệu nguy hại",
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Nhận diện, dán nhãn và quản lý hóa chất, chất thải và vật liệu có nguy cơ gây hại cho con người hoặc môi trường để bảo đảm xử lý, vận chuyển, lưu trữ, sử dụng, tái chế/tái sử dụng và thải bỏ an toàn; theo dõi và lưu hồ sơ dữ liệu chất thải nguy hại.",
        en: "Identify, label, and manage chemicals, waste, and materials hazardous to people or the environment to ensure safe handling, movement, storage, use, recycling or reuse, and disposal; track and document hazardous-waste data.",
      }),
      description: "RBA Code of Conduct v8.0 - Mục C3 (Hazardous Substances)",
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "C3 (Hazardous Substances)",
      page_reference: "Trang 6",
      original_quote: "Chemicals, waste, and other materials posing a hazard to humans or the environment shall be identified, labeled, and managed to ensure their safe handling, movement, storage, use, recycling or reuse, and disposal. Hazardous waste data shall be tracked and documented.",
      official_url: "https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf",
    },
{
      group_code: 'GRP-ENV',
      standard_code: 'VN-BVMT-D83',
      name: 'Phân loại & Lưu giữ rác thải nguy hại',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Chủ nguồn thải chất thải nguy hại phải thực hiện việc khai báo, phân định, phân loại, thu gom, lưu giữ và quản lý chất thải nguy hại theo đúng yêu cầu pháp luật; hồ sơ, khối lượng và loại chất thải phải được quản lý theo quy định chi tiết hiện hành.",
        en: "Hazardous-waste generators must declare, identify, classify, collect, store, and manage hazardous waste in accordance with applicable law; records, quantities, and waste types must be managed under current implementing rules.",
      }),
      description: 'Luật Bảo vệ môi trường 2020 - Điều 83',
      legal_document_name: 'Luật Bảo vệ môi trường 2020 (Luật số 72/2020/QH14)',
      article_reference: 'Điều 83 (Quản lý chất thải nguy hại)',
      page_reference: "Trang 70",
      original_quote: "Điều 83 Khoản 1: a) Khai báo khối lượng, loại chất thải nguy hại trong hồ sơ đề nghị cấp giấy phép môi trường hoặc nội dung đăng ký môi trường; b) Thực hiện phân định, phân loại, thu gom, lưu giữ riêng và không để lẫn với chất thải không nguy hại, bảo đảm không gây ô nhiễm môi trường; c) Tự tái sử dụng, tái chế, xử lý, đồng xử lý, thu hồi năng lượng theo quy định của pháp luật hoặc chuyển giao chất thải nguy hại cho cơ sở có giấy phép môi trường phù hợp để xử lý.\n\nĐiều 83 Khoản 2: a) Phải được lưu giữ riêng theo loại đã được phân loại; b) Không để lẫn chất thải nguy hại với chất thải thông thường; c) Không làm phát tán bụi, rò rỉ chất thải lỏng ra môi trường; d) Chỉ được lưu giữ trong một khoảng thời gian nhất định theo quy định của pháp luật.",
      official_url: 'https://vanban.chinhphu.vn/?pageid=27160&docid=202613',
    },
{
      group_code: 'GRP-ENV',
      standard_code: 'VN-BVMT-D39',
      name: 'Giấy phép xả thải & Giấy phép môi trường',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Dự án đầu tư, cơ sở thuộc đối tượng quy định tại Điều 39 phải có giấy phép môi trường trước khi vận hành chính thức theo lộ trình và điều kiện luật định. Điều 40 quy định nội dung chủ yếu của giấy phép môi trường; không dùng riêng hai điều này để kết luận mọi hành vi xả thải đều bị cấm trong mọi trường hợp.",
        en: "Investment projects and facilities falling within Article 39 must obtain an environmental permit before official operation, subject to statutory conditions and timing. Article 40 sets out the main contents of the permit; these provisions alone should not be used to claim that every discharge is prohibited in all circumstances.",
      }),
      description: 'Luật Bảo vệ môi trường 2020 - Điều 39, 40',
      legal_document_name: 'Luật Bảo vệ môi trường 2020 (Luật số 72/2020/QH14)',
      article_reference: 'Điều 39 & Điều 40 (Giấy phép môi trường)',
      page_reference: "Trang 29-30",
      original_quote: "Điều 39 - Khoản 1: Dự án đầu tư nhóm I, nhóm II và nhóm III có phát sinh nước thải, bụi, khí thải xả ra môi trường phải được xử lý hoặc phát sinh chất thải nguy hại phải được quản lý theo quy định về quản lý chất thải khi đi vào vận hành chính thức.\n\nĐiều 40 - Khoản 2: a) Nguồn phát sinh nước thải; luu lượng xả nước thải tối đa; dòng nước thải; các chất ô nhiễm và giá trị giới hạn của các chất ô nhiễm theo dòng nước thải; vị trí, phương thức xã nước thải và nguồn tiếp nhận nước thải; b) Nguồn phát sinh khí thải; lưu lượng xả khí thải tối đa; dòng khí thải; các chất ô nhiễm và giá trị giới hạn của các chất ô nhiễm theo dòng khí thải; vị trí, phương thức xả khí thải; c) Nguồn phát sinh và giá trị giới hạn đối với tiếng ồn, độ rung; d) Công trình, hệ thống thiết bị xử lý chất thải nguy hại; mã chất thải nguy hại và khối lượng được phép xử lý, số lượng trạm trung chuyển chất thải nguy hại, địa bàn hoạt động đối với dự án đầu tư, cơ sở thực hiện dịch vụ xủ lý chất thải nguy hại; đ) Loại, khối lượng phế liệu được phép nhập khẩu đối với dự án đầu tư, cơ sở có nhập khẩu phế liệu từ nước ngoài làm nguyên liệu sản xuất.",
      official_url: 'https://vanban.chinhphu.vn/?pageid=27160&docid=202613',
    },
{
      group_code: 'GRP-ENV',
      standard_code: "RBA-C5.1",
      name: "Kiểm soát khí thải phát sinh từ hoạt động",
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Đặc trưng hóa, giám sát định kỳ, kiểm soát và xử lý khí thải phát sinh từ hoạt động trước khi thải ra môi trường theo yêu cầu; quản lý các chất làm suy giảm tầng ô-dôn theo Nghị định thư Montreal và quy định áp dụng.",
        en: "Characterize, routinely monitor, control, and treat operational air emissions before discharge as required; manage ozone-depleting substances under the Montreal Protocol and applicable regulations.",
      }),
      description: "RBA Code of Conduct v8.0 - Mục C5 (Air Emissions)",
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "C5 (Air Emissions)",
      page_reference: "Trang 6",
      original_quote: "Air emissions of volatile organic chemicals, aerosols, corrosives, particulates, ozone depleting substances, and combustion byproducts generated from operations shall be characterized, routinely monitored, controlled, and treated as required prior to discharge. Ozone-depleting substances shall be effectively managed in accordance with the Montreal Protocol and applicable regulations. Participants shall conduct routine monitoring of the performance of its air emission control systems.",
      official_url: 'https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf',
    },
{
      group_code: 'GRP-ENV',
      standard_code: "RBA-C4.1",
      name: "Quản lý chất thải rắn thông thường",
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Thiết lập cách tiếp cận có hệ thống để nhận diện, quản lý, giảm thiểu và xử lý hoặc tái chế có trách nhiệm chất thải rắn không nguy hại; theo dõi và lưu hồ sơ dữ liệu chất thải.",
        en: "Implement a systematic approach to identify, manage, reduce, and responsibly dispose of or recycle non-hazardous solid waste; track and document waste data.",
      }),
      description: "RBA Code of Conduct v8.0 - Mục C4 (Solid Waste)",
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "C4 (Solid Waste)",
      page_reference: "Trang 6",
      original_quote: "Participants shall implement a systematic approach to identify, manage, reduce, and responsibly dispose of or recycle solid waste (non-hazardous). Waste data shall be tracked and documented.",
      official_url: 'https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf',
    },
{
      group_code: 'GRP-ENV',
      standard_code: 'RBA-C7.1',
      name: 'Quản lý nguồn nước, sử dụng nước và nước thải',
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Thiết lập chương trình quản lý nước để ghi nhận, mô tả và giám sát nguồn nước, lượng nước sử dụng và lượng nước thải; tìm cơ hội tiết kiệm nước, kiểm soát đường dẫn gây ô nhiễm; đặc trưng hóa, giám sát, kiểm soát và xử lý nước thải trước khi xả hoặc thải bỏ; định kỳ theo dõi hiệu quả hệ thống xử lý và ngăn chứa nước thải.',
        en: 'Implement a water-management program to document, characterize, and monitor water sources, use, and discharge; seek conservation opportunities, control contamination pathways, and characterize, monitor, control, and treat wastewater before discharge or disposal.',
      }),
      description: 'RBA Code of Conduct v8.0 - Mục C7 (Water Management)',
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: 'C7 (Water Management)',
      page_reference: "Trang 7",
      original_quote: "All wastewater shall be characterized, monitored, controlled, and treated as required prior to discharge or disposal. Participants shall conduct routine monitoring of the performance of its wastewater treatment and containment systems to ensure optimal performance and regulatory compliance.",
      official_url: 'https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf',
    },
{
      group_code: 'GRP-ETHICS',
      standard_code: 'RBA-D1.1',
      name: 'Chống hối lộ và tham nhũng',
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Áp dụng chính sách không khoan nhượng (Zero Tolerance) đối với mọi hành vi đưa hoặc nhận hối lộ, tống tiền, biển thủ hoặc nhận tiền hoa hồng, lại quả (kickback) bất hợp pháp dưới mọi hình thức.',
        en: 'Enforce a Zero Tolerance policy against all forms of bribery, extortion, embezzlement, or illegal commissions and kickbacks.',
      }),
      description: 'RBA Code of Conduct v8.0 - Mục D1 & D2',
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "D1 (Business Integrity)",
      page_reference: "Trang 8",
      original_quote: "The highest standards of integrity shall be upheld in all business interactions. Participants shall have a zero-tolerance policy to prohibit any and all forms of bribery, corruption, extortion and embezzlement.",
      official_url: "https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf",
    },
{
      group_code: 'GRP-ETHICS',
      standard_code: 'VN-PCTN-D80',
      name: "Nhận diện hành vi tham nhũng trong khu vực ngoài nhà nước",
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Hành vi tham nhũng trong khu vực ngoài nhà nước do người có chức vụ, quyền hạn trong doanh nghiệp, tổ chức khu vực ngoài nhà nước thực hiện bao gồm tham ô tài sản, nhận hối lộ, đưa hối lộ hoặc môi giới hối lộ để giải quyết công việc của doanh nghiệp, tổ chức mình vì vụ lợi. Tiêu chí này dùng để nhận diện hành vi; không được hiểu là mọi doanh nghiệp đều thuộc phạm vi áp dụng toàn bộ cơ chế tại Điều 80.",
        en: "Corruption in the non-state sector includes embezzlement, taking bribes, and giving or brokering bribes to resolve the affairs of the enterprise or organization for personal gain. This criterion identifies conduct; it does not imply that every enterprise is subject to all measures under Article 80.",
      }),
      description: "Luật Phòng, chống tham nhũng 2018 - Điều 2 khoản 2: các hành vi tham nhũng trong khu vực ngoài nhà nước",
      legal_document_name: "Luật Phòng, chống tham nhũng 2018 (Luật số 36/2018/QH14)",
      article_reference: "Điều 2 khoản 2 điểm a, b và c",
      page_reference: "Trang 5",
      original_quote: "2. Các hành vi tham nhũng trong khu vực ngoài nhà nước do người có chức vụ, quyền hạn trong doanh nghiệp, tổ chức khu vực ngoài nhà nước thực hiện bao gồm: a) Tham ô tài sản; b) Nhận hối lộ; c) Đưa hối lộ, môi giới hối lộ để giải quyết công việc của doanh nghiệp, tổ chức mình vì vụ lợi.",
      official_url: "https://vanban.chinhphu.vn/?docid=206104&pageid=27160",
    },
{
      group_code: 'GRP-ETHICS',
      standard_code: 'VN-PCTN-D79',
      name: 'Kiểm soát nội bộ & Phòng ngừa tham nhũng',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Doanh nghiệp phải ban hành và thực hiện quy tắc ứng xử, kiểm soát xung đột lợi ích và cơ chế tự kiểm tra nội bộ; thiết lập kênh tiếp nhận tố cáo hành vi tham nhũng và cam kết bảo vệ bí mật người phản ánh sai phạm.',
        en: 'Enterprises must issue and enforce codes of conduct, conflict-of-interest controls, and internal self-inspection mechanisms, alongside confidential whistleblowing channels with non-retaliation protection.',
      }),
      description: "Luật Phòng, chống tham nhũng 2018 - Điều 79: doanh nghiệp và tổ chức kinh tế khác ban hành, thực hiện quy tắc ứng xử và cơ chế kiểm soát nội bộ nhằm phòng ngừa tham nhũng",
      legal_document_name: 'Luật Phòng, chống tham nhũng 2018 (Luật số 36/2018/QH14)',
      article_reference: "Điều 79 khoản 1 và khoản 2",
      page_reference: "Trang 42",
      original_quote: "1. Doanh nghiệp và các tổ chức kinh tế khác ban hành, thực hiện quy tắc ứng xử, cơ chế kiểm soát nội bộ nhằm phòng ngừa xung đột lợi ích, ngăn chặn hành vi tham nhũng và xây dựng văn hóa kinh doanh lành mạnh, không tham nhũng. 2. Hiệp hội doanh nghiệp, hiệp hội ngành nghề có trách nhiệm tổ chức, động viên, khuyến khích thành viên, hội viên xây dựng môi trường kinh doanh lành mạnh, không tham nhũng; giám sát việc chấp hành pháp luật về phòng, chống tham nhũng của thành viên, hội viên, tích cực tham gia vào việc hoàn thiện chính sách, pháp luật.",
      official_url: 'https://vanban.chinhphu.vn/?docid=206104&pageid=27160',
    },
    {
      group_code: 'GRP-ETHICS',
      standard_code: 'RBA-D2.1',
      name: 'Cấm hối lộ và lợi ích không chính đáng',
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Không được hứa hẹn, đề nghị, cho phép, đưa hoặc nhận hối lộ hay bất kỳ lợi ích không chính đáng nào, trực tiếp hoặc gián tiếp thông qua bên thứ ba, nhằm đạt được hoặc duy trì hoạt động kinh doanh hay tạo lợi thế không phù hợp. Phải có thủ tục giám sát, lưu trữ hồ sơ và thực thi để bảo đảm tuân thủ pháp luật chống tham nhũng.',
        en: 'Do not promise, offer, authorize, give, or accept bribes or other improper advantages, directly or indirectly through third parties, to obtain or retain business or gain an improper advantage. Implement monitoring, recordkeeping, and enforcement procedures to ensure compliance with anti-corruption laws.',
      }),
      description: 'RBA Code of Conduct v8.0.1 - Mục D2 (No Improper Advantage)',
      legal_document_name: 'Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)',
      article_reference: 'D2 (No Improper Advantage)',
      page_reference: 'Trang 8',
      original_quote: "Bribes or other means of obtaining undue or improper advantage shall not be promised, offered, authorized, given, or accepted. This prohibition covers promising, offering, authorizing, giving or accepting anything of value, either directly or indirectly through a third party, in order to obtain or retain business, direct business to any person, or otherwise gain an improper advantage. Monitoring, record keeping, and enforcement procedures shall be implemented to ensure compliance with anti-corruption laws.",
      official_url: 'https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf',
    },
{
      group_code: 'GRP-ETHICS',
      standard_code: "RBA-D7.1",
      name: "Truy xuất nguồn gốc khoáng sản có trách nhiệm",
      jurisdiction: 'Global',
      priority_level: 2,
      content_i18n: JSON.stringify({
        vi: 'Minh bạch chuỗi cung ứng vật liệu; thực hiện thẩm định nguồn gốc và không thu mua, sử dụng khoáng sản xung đột (Thiếc, Tantali, Vonfram, Vàng - 3TG) có nguồn gốc phi pháp.',
        en: 'Ensure supply chain material transparency; conduct due diligence and refrain from sourcing or using illegal conflict minerals (Tin, Tantalum, Tungsten, Gold - 3TG).',
      }),
      description: "RBA Code of Conduct v8.0 - Mục D7 (Responsible Sourcing of Minerals)",
      legal_document_name: "Responsible Business Alliance Code of Conduct, Version 8.0.1 (2025)",
      article_reference: "D7 (Responsible Sourcing of Minerals)",
      page_reference: "Trang 9",
      original_quote: "Participants shall adopt a policy and exercise due diligence on the source and chain of custody of the tantalum, tin, tungsten, gold, and cobalt in the products they manufacture to reasonably assure that they are sourced in a way consistent with the Organisation for Economic Co-operation and Development (OECD) Guidance for Responsible Supply Chains of Minerals from Conflict-Affected and High-Risk Areas or an equivalent and recognized due diligence framework.",
      official_url: 'https://www.responsiblebusiness.org/media/docs/RBACodeofConduct8.0_English.pdf',
    },
{
      group_code: 'GRP-CONTRACT',
      standard_code: 'VN-BLDS-D428',
      name: 'Điều kiện đơn phương chấm dứt hợp đồng',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Quyền đơn phương chấm dứt hợp đồng chỉ được áp dụng khi một bên vi phạm nghiêm trọng nghĩa vụ hoặc theo đúng căn cứ đã thỏa thuận trong hợp đồng hoặc do luật định. Bên chấm dứt có nghĩa vụ thông báo ngay cho bên kia biết; nếu không thông báo mà gây thiệt hại thì phải bồi thường. Hợp đồng không được quy định quyền tùy tiện đơn phương chấm dứt không có căn cứ hoặc vi phạm trình tự luật định.',
        en: 'The right to unilaterally terminate a contract may only be exercised when a party materially breaches obligations, or pursuant to agreed contract conditions or statutory grounds. The terminating party must notify the other party immediately; failure to notify resulting in losses requires compensation. Contracts must not stipulate arbitrary termination rights lacking lawful grounds or violating statutory procedures.',
      }),
      description: 'Bộ luật Dân sự 2015 - Điều 428 & Luật Thương mại 2005 - Điều 310',
      legal_document_name: 'Bộ luật Dân sự 2015 (Luật số 91/2015/QH13)',
      article_reference: 'Điều 428 (Đơn phương chấm dứt thực hiện hợp đồng)',
      page_reference: "Trang 108",
      original_quote: "Điều 428. Đơn phương chấm dứt thực hiện hợp đồng (Bộ luật Dân sự 2015): 1. Một bên có quyền đơn phương chấm dứt thực hiện hợp đồng và không phải bồi thường thiệt hại khi bên kia vi phạm nghiêm trọng nghĩa vụ trong hợp đồng hoặc các bên có thỏa thuận hoặc pháp luật có quy định; 2. Bên đơn phương chấm dứt thực hiện hợp đồng phải thông báo ngay cho bên kia biết về việc chấm dứt hợp đồng, nếu không thông báo mà gây thiệt hại thì phải bồi thường; 3. Khi hợp đồng bị đơn phương chấm dứt thực hiện thì hợp đồng chấm dứt kể từ thời điểm bên kia nhận được thông báo chấm dứt. Các bên không phải tiếp tục thực hiện nghĩa vụ, trừ thỏa thuận về phạt vi phạm, bồi thường thiệt hại và thỏa thuận về giải quyết tranh chấp. Bên đã thực hiện nghĩa vụ có quyền yêu cầu bên kia thanh toán phần nghĩa vụ đã thực hiện; 4. Bên bị thiệt hại do hành vi không thực hiện đúng nghĩa vụ trong hợp đồng của bên kia được bồi thường; 5. Trường hợp việc đơn phương chấm dứt thực hiện hợp đồng không có căn cứ quy định tại khoản 1 Điều này thì bên đơn phương chấm dứt thực hiện hợp đồng được xác định là bên vi phạm nghĩa vụ và phải thực hiện trách nhiệm dân sự theo quy định của Bộ luật này, luật khác có liên quan do không thực hiện đúng nghĩa vụ trong hợp đồng.",
      official_url: 'https://vanban.chinhphu.vn/?pageid=27160&docid=183188',
    },
{
      group_code: 'GRP-CONTRACT',
      standard_code: 'VN-BLDS-D428TT',
      name: 'Nghĩa vụ thanh toán và quyết toán khi chấm dứt hợp đồng',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Khi hợp đồng chấm dứt hoặc bị hủy bỏ, bên đã hoàn thành nghĩa vụ hoặc cung cấp hàng hóa, dịch vụ được nghiệm thu có quyền yêu cầu bên kia thanh toán phần nghĩa vụ đã thực hiện. Nghiêm cấm điều khoản cho phép một bên tự ý chiếm giữ, tịch thu toàn bộ khoản tiền dịch vụ đã nghiệm thu hoặc khấu trừ bồi thường, phạt vi phạm mà không có căn cứ hợp pháp hoặc vượt quá giới hạn luật định.',
        en: 'Upon contract termination or cancellation, a party having performed obligations or delivered accepted goods/services is entitled to demand payment for the performed portion. Clauses permitting arbitrary withholding, forfeiture of payments for accepted work, or unjustified deductions of penalties/damages exceeding statutory limits are strictly prohibited.',
      }),
      description: "Bộ luật Dân sự 2015 - hậu quả pháp lý của việc đơn phương chấm dứt thực hiện hợp đồng; bỏ viện dẫn Điều 311 Luật Thương mại vì URL nguồn chỉ dẫn Bộ luật Dân sự.",
      legal_document_name: 'Bộ luật Dân sự 2015 (Luật số 91/2015/QH13)',
      article_reference: "Điều 428 khoản 3 Bộ luật Dân sự 2015",
      page_reference: "Trang 108",
      original_quote: "Điều 428 khoản 3: Khi hợp đồng bị đơn phương chấm dứt thực hiện thì hợp đồng chấm dứt kể từ thời điểm bên kia nhận được thông báo chấm dứt. Các bên không phải tiếp tục thực hiện nghĩa vụ, trừ thỏa thuận về phạt vi phạm, bồi thường thiệt hại và thỏa thuận về giải quyết tranh chấp. Bên đã thực hiện nghĩa vụ có quyền yêu cầu bên kia thanh toán phần nghĩa vụ đã thực hiện.",
      official_url: 'https://vanban.chinhphu.vn/?pageid=27160&docid=183188',
    },
{
      group_code: 'GRP-CONTRACT',
      standard_code: 'VN-BLDS-D4TC',
      name: "Bảo vệ quyền dân sự và quyền yêu cầu cơ quan có thẩm quyền bảo vệ",
      jurisdiction: 'VN',
      priority_level: 2,
      content_i18n: JSON.stringify({
        vi: "Bảo đảm các bên có quyền dân sự được pháp luật công nhận, tôn trọng, bảo vệ và bảo đảm; khi quyền dân sự bị xâm phạm, chủ thể có thể yêu cầu cơ quan có thẩm quyền áp dụng biện pháp bảo vệ theo Bộ luật Dân sự và pháp luật liên quan.",
        en: "Ensure civil rights are recognized, respected, protected, and guaranteed by law. Where civil rights are infringed, the rights holder may request competent authorities to apply protective measures under the Civil Code and relevant law.",
      }),
      description: "Bộ luật Dân sự 2015 - nguyên tắc bảo vệ quyền dân sự và phương thức bảo vệ quyền dân sự; bỏ viện dẫn Điều 317 Luật Thương mại vì không có URL nguồn tương ứng trong bản ghi này.",
      legal_document_name: 'Bộ luật Dân sự 2015 (Luật số 91/2015/QH13)',
      article_reference: "Điều 4 khoản 2; Điều 14 khoản 1 Bộ luật Dân sự 2015",
      page_reference: "Trang 2; Trang 4",
      original_quote: "Điều 4, khoản 2 – Áp dụng Bộ luật dân sự: “Luật khác có liên quan điều chỉnh quan hệ dân sự trong các lĩnh vực cụ thể không được trái với các nguyên tắc cơ bản của pháp luật dân sự quy định tại Điều 3 của Bộ luật này.”\n\nĐiều 14, khoản 1 – Bảo vệ quyền dân sự thông qua cơ quan có thẩm quyền: “Tòa án, cơ quan có thẩm quyền khác có trách nhiệm tôn trọng, bảo vệ quyền dân sự của cá nhân, pháp nhân.\nTrường hợp quyền dân sự bị xâm phạm hoặc có tranh chấp thì việc bảo vệ quyền được thực hiện theo pháp luật tố tụng tại Tòa án hoặc trọng tài.\nViệc bảo vệ quyền dân sự theo thủ tục hành chính được thực hiện trong trường hợp luật quy định. Quyết định giải quyết vụ việc theo thủ tục hành chính có thể được xem xét lại tại Tòa án.”",
      official_url: 'https://vanban.chinhphu.vn/?pageid=27160&docid=183188',
    },
{
      group_code: 'GRP-CONTRACT',
      standard_code: 'SYS-FIN-CONSISTENCY',
      name: 'Đối chiếu tính nhất quán số liệu tài chính trong hợp đồng',
      jurisdiction: 'Global',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Kiểm tra tính nhất quán số học và logic tài chính trong hợp đồng: đơn giá nhân số lượng phải bằng thành tiền; tổng các khoản mục chi phí phải bằng tổng giá trị hợp đồng trước thuế; giá trị trước thuế cộng thuế VAT phải bằng tổng giá trị thanh toán; số tiền ghi bằng chữ và số tiền ghi bằng số phải thống nhất; tổng các đợt thanh toán phải khớp với 100% giá trị hợp đồng; tỷ lệ phần trăm thanh toán phải tương ứng với số tiền thực tế. Cảnh báo các trường hợp mâu thuẫn số liệu giữa điều khoản thanh toán, bảng kê chi tiết và phụ lục đính kèm.',
        en: 'Verify arithmetic consistency and financial logic in contracts: unit price multiplied by quantity must equal line amount; sum of line items must equal subtotal before tax; subtotal plus VAT must equal total payment value; amounts in words and in numbers must match; sum of payment installments must equal 100% contract value; percentage shares must correspond to actual values. Alert on numerical discrepancies between payment terms, quotation tables, and annexes.',
      }),
      description: "Quy tắc kiểm soát nội bộ do ANHQUY xây dựng để đối chiếu đơn giá, số lượng, thuế suất, thành tiền và điều khoản thanh toán. Không viện dẫn Bộ luật Dân sự hoặc văn bản pháp luật làm nguồn của quy tắc này.",
      legal_document_name: "Tiêu chuẩn nội bộ ANHQUY (không phải văn bản pháp luật)",
      article_reference: "Quy tắc kiểm soát số học và đối chiếu dòng tiền nội bộ",
      page_reference: "Không áp dụng (tiêu chuẩn nội bộ)",
      original_quote: "",
      official_url: "",
    },
{
      group_code: 'GRP-CONTRACT',
      standard_code: 'VN-LTM-D300',
      name: 'Phạt vi phạm, bồi thường thiệt hại và lãi chậm thanh toán',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Điều khoản phạt vi phạm trong hợp đồng thương mại phải tuân thủ mức phạt do các bên thỏa thuận nhưng không được vượt quá 8% giá trị phần nghĩa vụ hợp đồng bị vi phạm (Điều 301 Luật Thương mại 2005), trừ trường hợp luật chuyên ngành có quy định khác. Phân biệt rõ chế tài phạt vi phạm với nghĩa vụ bồi thường thiệt hại thực tế (phải chứng minh tổn thất và mối quan hệ nhân quả). Thỏa thuận về lãi suất chậm thanh toán phải có căn cứ phù hợp với Điều 306 Luật Thương mại hoặc Điều 357, 468 Bộ luật Dân sự 2015.',
        en: 'Penalty clauses in commercial contracts must adhere to agreed terms but shall not exceed 8% of the value of the breached contractual obligation portion (Article 301 Commercial Law 2005), unless specialized laws provide otherwise. Distinguish penalty for breach from liability for actual damages (requiring proof of actual loss and direct causation). Late payment interest agreements must comply with Article 306 Commercial Law or Articles 357, 468 Civil Code 2015.',
      }),
      description: "Luật Thương mại 2005 - phạt vi phạm, bồi thường thiệt hại và lãi do chậm thanh toán trong hoạt động thương mại. Không gộp Điều 418 Bộ luật Dân sự vào bản ghi khi URL nguồn chỉ dẫn Luật Thương mại.",
      legal_document_name: "Luật Thương mại 2005 (Luật số 36/2005/QH11)",
      article_reference: "Điều 300, 301, 302 và 306 Luật Thương mại 2005",
      page_reference: "Trang 76; Trang 77",
      original_quote: "Điều 300. “Phạt vi phạm là việc bên bị vi phạm yêu cầu bên vi phạm trả một khoản tiền phạt do vi phạm hợp đồng nếu trong hợp đồng có thoả thuận, trừ các trường hợp miễn trách nhiệm quy định tại Điều 294 của Luật này.”\n\nĐiều 301. “Mức phạt đối với vi phạm nghĩa vụ hợp đồng hoặc tổng mức phạt đối với nhiều vi phạm do các bên thoả thuận trong hợp đồng, nhưng không quá 8% giá trị phần nghĩa vụ hợp đồng bị vi phạm, trừ trường hợp quy định tại Điều 266 của Luật này.”\n\nĐiều 302. “1. Bồi thường thiệt hại là việc bên vi phạm bồi thường những tổn thất do hành vi vi phạm hợp đồng gây ra cho bên bị vi phạm. 2. Giá trị bồi thường thiệt hại bao gồm giá trị tổn thất thực tế, trực tiếp mà bên bị vi phạm phải chịu do bên vi phạm gây ra và khoản lợi trực tiếp mà bên bị vi phạm đáng lẽ được hưởng nếu không có hành vi vi phạm.”\n\nĐiều 306. “Trường hợp bên vi phạm hợp đồng chậm thanh toán tiền hàng hay chậm thanh toán thù lao dịch vụ và các chi phí hợp lý khác thì bên bị vi phạm hợp đồng có quyền yêu cầu trả tiền lãi trên số tiền chậm trả đó theo lãi suất nợ quá hạn trung bình trên thị trường tại thời điểm thanh toán tương ứng với thời gian chậm trả, trừ trường hợp có thoả thuận khác hoặc pháp luật có quy định khác.”",
      official_url: "https://vanban.chinhphu.vn/?classid=1&docid=14765&pageid=27160&typegroupid=3",
    },
{
      group_code: 'GRP-IP',
      standard_code: 'VN-IP-D20',
      name: 'Quyền tác giả và bản quyền phần mềm',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Việc sử dụng, sao chép, phân phối hoặc tích hợp phần mềm máy tính, mã nguồn, tài liệu kỹ thuật, bản vẽ hoặc tác phẩm được bảo hộ trong hợp đồng phải có giấy phép hợp pháp hoặc được chủ sở hữu quyền tác giả đồng ý bằng văn bản. Nghiêm cấm hành vi cung cấp phần mềm không có bản quyền, sao chép trái phép hoặc sử dụng vượt quá phạm vi li-xăng.',
        en: 'The use, reproduction, distribution, or integration of computer programs, source code, technical documentation, drawings, or copyrighted works in contracts must possess valid licensing or written authorization from copyright holders. Delivering unlicensed software, illicit copying, or exceeding authorized licensing scope is strictly prohibited.',
      }),
      description: "Văn bản hợp nhất 160/2026/VBHN-LQ-VPQH - Điều 20 (quyền tài sản), Điều 22 (quyền tác giả đối với chương trình máy tính, sưu tập dữ liệu), Điều 28 (hành vi xâm phạm quyền tác giả).",
      legal_document_name: "Văn bản hợp nhất 160/2026/VBHN-LQ-VPQH (Luật Sở hữu trí tuệ)",
      article_reference: "Điều 20, 22 và 28",
      page_reference: "Trang 18; Trang 20; Trang 25",
      original_quote: "Điều 20 khoản 1: “Quyền tài sản bao gồm: a) Làm tác phẩm phái sinh; b) Biểu diễn tác phẩm trước công chúng trực tiếp hoặc gián tiếp thông qua các bản ghi âm, ghi hình hoặc bất kỳ phương tiện kỹ thuật nào tại địa điểm mà công chúng có thể tiếp cận được nhưng công chúng không thể tự do lựa chọn thời gian và từng phần tác phẩm;”\n\nĐiều 22 khoản 1: “Chương trình máy tính được bảo hộ như tác phẩm văn học, dù được thể hiện dưới dạng mã nguồn hay mã máy.”\n\nĐiều 28 khoản 1 và khoản 2: “Xâm phạm quyền nhân thân quy định tại Điều 19 của Luật này. Xâm phạm quyền tài sản quy định tại Điều 20 của Luật này.”",
      official_url: "https://congbao.chinhphu.vn/van-ban/van-ban-hop-nhat-so-160-2026-vbhn-lq-vpqh-470657/69077.htm",
    },
{
      group_code: 'GRP-IP',
      standard_code: 'VN-IP-D129',
      name: 'Bảo vệ quyền sở hữu công nghiệp',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Chỉ sử dụng, khai thác, sản xuất, lưu thông hoặc gắn dấu hiệu thuộc đối tượng sở hữu công nghiệp trong phạm vi quyền được xác lập hoặc được chủ sở hữu cho phép. Rà soát nguy cơ xâm phạm sáng chế, kiểu dáng công nghiệp, thiết kế bố trí và nhãn hiệu; riêng Điều 129 khoản 1 quy định các hành vi sử dụng dấu hiệu đối với nhãn hiệu được bảo hộ mà không được phép.",
        en: "Use, exploit, manufacture, distribute, or apply industrial-property subject matter only within established rights or with the rights holder’s authorization. Review risks of infringing patents, industrial designs, layout designs, and trademarks; Article 129(1) specifically addresses unauthorized use of signs in relation to protected trademarks.",
      }),
      description: "Văn bản hợp nhất 160/2026/VBHN-LQ-VPQH - Điều 123 (quyền chủ sở hữu), Điều 124 (sử dụng đối tượng SHCN), Điều 126 (xâm phạm sáng chế/kiểu dáng/thiết kế bố trí), Điều 129 khoản 1 (xâm phạm nhãn hiệu).",
      legal_document_name: "Văn bản hợp nhất 160/2026/VBHN-LQ-VPQH (Luật Sở hữu trí tuệ)",
      article_reference: "Điều 123 khoản 1; Điều 124; Điều 126; Điều 129 khoản 1",
      page_reference: "Trang 80; Trang 81; Trang 84; Trang 85",
      original_quote: "Điều 123 khoản 1: “Chủ sở hữu đối tượng sở hữu công nghiệp có các quyền tài sản sau đây: a) Sử dụng, cho phép người khác sử dụng đối tượng sở hữu công nghiệp theo quy định tại Điều 124 và Chương X của Luật này; b) Ngăn cấm người khác sử dụng đối tượng sở hữu công nghiệp theo quy định tại Điều 125 của Luật này; c) Định đoạt đối tượng sở hữu công nghiệp theo quy định tại Chương X của Luật này.”\n\nĐiều 126 khoản 1: “Sử dụng sáng chế được bảo hộ, kiểu dáng công nghiệp được bảo hộ hoặc kiểu dáng công nghiệp không khác biệt đáng kể với kiểu dáng đó, thiết kế bố trí được bảo hộ hoặc bất kỳ phần nào có tính nguyên gốc của thiết kế bố trí đó trong thời hạn hiệu lực của văn bằng bảo hộ mà không được phép của chủ sở hữu.”\n\nĐiều 129 khoản 1: “Các hành vi sau đây được thực hiện mà không được phép của chủ sở hữu nhãn hiệu thì bị coi là xâm phạm quyền đối với nhãn hiệu.”",
      official_url: "https://congbao.chinhphu.vn/van-ban/van-ban-hop-nhat-so-160-2026-vbhn-lq-vpqh-470657/69077.htm",
    },
{
      group_code: 'GRP-IP',
      standard_code: 'VN-IP-D84',
      name: 'Bảo vệ bí mật kinh doanh trong hợp đồng',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Bí mật kinh doanh chỉ được bảo hộ khi đáp ứng điều kiện luật định, gồm việc không phải hiểu biết thông thường, tạo lợi thế trong kinh doanh khi sử dụng và được chủ sở hữu bảo mật bằng biện pháp cần thiết. Điều khoản bảo mật trong hợp đồng là biện pháp quản trị được khuyến nghị để xác định thông tin, phạm vi sử dụng và nghĩa vụ không tiết lộ; không diễn giải thành yêu cầu bắt buộc chung được nêu nguyên văn tại Điều 84.",
        en: "A trade secret is protected only if statutory conditions are met: it is not common knowledge, provides a business advantage when used, and is protected by necessary confidentiality measures. Contractual confidentiality clauses are a recommended control to define the information, permitted use, and non-disclosure duties; Article 84 should not be misrepresented as imposing a universal contract-clause requirement.",
      }),
      description: "Văn bản hợp nhất 160/2026/VBHN-LQ-VPQH - Điều 84 (điều kiện bảo hộ bí mật kinh doanh) và Điều 127 (hành vi xâm phạm quyền đối với bí mật kinh doanh).",
      legal_document_name: "Văn bản hợp nhất 160/2026/VBHN-LQ-VPQH (Luật Sở hữu trí tuệ)",
      article_reference: "Điều 84; Điều 127 khoản 1",
      page_reference: "Trang 56; Trang 84",
      original_quote: "Điều 84: “Bí mật kinh doanh được bảo hộ nếu đáp ứng các điều kiện sau đây: 1. Không phải là hiểu biết thông thường và không dễ dàng có được; 2. Khi được sử dụng trong kinh doanh sẽ tạo cho người nắm giữ bí mật kinh doanh lợi thế so với người không nắm giữ hoặc không sử dụng bí mật kinh doanh đó; 3. Được chủ sở hữu bảo mật bằng các biện pháp cần thiết để bí mật kinh doanh đó không bị bộc lộ và không dễ dàng tiếp cận được.”\n\nĐiều 127 khoản 1 điểm a và b: “Tiếp cận, thu thập thông tin thuộc bí mật kinh doanh bằng cách chống lại các biện pháp bảo mật của người kiểm soát hợp pháp bí mật kinh doanh đó; b) Bộc lộ, sử dụng thông tin thuộc bí mật kinh doanh mà không được phép của chủ sở hữu bí mật kinh doanh đó.”",
      official_url: "https://congbao.chinhphu.vn/van-ban/van-ban-hop-nhat-so-160-2026-vbhn-lq-vpqh-470657/69077.htm",
    },
{
      group_code: 'GRP-IP',
      standard_code: 'VN-IP-D139',
      name: 'Xác lập và chuyển giao quyền sở hữu trí tuệ hình thành trong hợp đồng',
      jurisdiction: 'VN',
      priority_level: 2,
      content_i18n: JSON.stringify({
        vi: "Hợp đồng giao việc hoặc thuê sáng tạo cần xác định rõ quyền sở hữu đối với kết quả sáng tạo. Đối với tác phẩm được tạo ra theo hợp đồng, áp dụng quy tắc chủ sở hữu quyền tác giả tại Điều 39 trừ khi có thỏa thuận khác. Việc chuyển nhượng quyền sở hữu công nghiệp phải nằm trong phạm vi được bảo hộ theo Điều 139; việc cấp quyền sử dụng phải lập thành hợp đồng bằng văn bản và quy định rõ phạm vi, thời hạn, giá, quyền và nghĩa vụ theo Điều 141, 142 và 144.",
        en: "Commissioning or service contracts should clearly allocate ownership of creative deliverables. For works created under contract, Article 39 sets the copyright-ownership rule unless otherwise agreed. Industrial-property assignments must remain within the protected scope under Article 139; licenses must be in writing and specify scope, term, price, rights, and obligations under Articles 141, 142, and 144.",
      }),
      description: "Văn bản hợp nhất 160/2026/VBHN-LQ-VPQH - Điều 39 (chủ sở hữu quyền tác giả đối với tác phẩm được giao nhiệm vụ/đặt hàng theo hợp đồng); Điều 139 (điều kiện hạn chế chuyển nhượng SHCN); Điều 141-142 (chuyển quyền sử dụng và hạn chế); Điều 144 (nội dung hợp đồng sử dụng SHCN).",
      legal_document_name: "Văn bản hợp nhất 160/2026/VBHN-LQ-VPQH (Luật Sở hữu trí tuệ)",
      article_reference: "Điều 39 khoản 1, 2; Điều 139; Điều 141; Điều 142; Điều 144",
      page_reference: "Trang 33; Trang 92; Trang 93; Trang 94",
      original_quote: "Điều 39 khoản 2: “Tổ chức, cá nhân giao kết hợp đồng với tác giả sáng tạo ra tác phẩm là chủ sở hữu các quyền quy định tại Điều 20 và khoản 3 Điều 19 của Luật này, trừ trường hợp có thoả thuận khác.”\n\nĐiều 139 khoản 1: “Chủ sở hữu quyền sở hữu công nghiệp chỉ được chuyển nhượng quyền của mình trong phạm vi được bảo hộ.”\n\nĐiều 141 khoản 2: “Việc chuyển quyền sử dụng đối tượng sở hữu công nghiệp phải được thực hiện dưới hình thức hợp đồng bằng văn bản (sau đây gọi là hợp đồng sử dụng đối tượng sở hữu công nghiệp).”\n\nĐiều 144 khoản 1: “Hợp đồng sử dụng đối tượng sở hữu công nghiệp phải có các nội dung chủ yếu sau đây: a) Tên và địa chỉ đầy đủ của bên chuyển quyền và bên được chuyển quyền; b) Căn cứ chuyển giao quyền sử dụng; c) Dạng hợp đồng; d) Phạm vi chuyển giao, gồm giới hạn quyền sử dụng, giới hạn lãnh thổ; đ) Thời hạn hợp đồng; e) Giá chuyển giao quyền sử dụng; g) Quyền và nghĩa vụ của bên chuyển quyền và bên được chuyển quyền.”",
      official_url: "https://congbao.chinhphu.vn/van-ban/van-ban-hop-nhat-so-160-2026-vbhn-lq-vpqh-470657/69077.htm",
    },
{
      group_code: 'GRP-DATA',
      standard_code: "VN-BVDLCN-D91",
      name: "Bảo vệ dữ liệu cá nhân trong hoạt động cung ứng",
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: "Các bên khi thu thập, phân tích, lưu trữ, cung cấp hoặc xử lý dữ liệu cá nhân phải xác định vai trò và mục đích xử lý, tuân thủ điều kiện xử lý theo Luật Bảo vệ dữ liệu cá nhân 2025; việc thu thập dữ liệu phải có sự đồng ý trước của chủ thể dữ liệu, trừ trường hợp luật quy định khác. Sự đồng ý phải tự nguyện, cụ thể và thể hiện rõ loại dữ liệu, mục đích xử lý, bên kiểm soát dữ liệu và quyền, nghĩa vụ của chủ thể dữ liệu. Việc xử lý phải tuân thủ Nghị định 356/2025/NĐ-CP và các quy định hướng dẫn hiện hành.",
        en: "When collecting, analyzing, storing, providing, or otherwise processing personal data, parties must determine their processing roles and purposes and comply with the Personal Data Protection Law 2025. Collection generally requires prior consent unless a statutory exception applies. Consent must be voluntary and specific, and identify the data, purpose, controller, and data subject rights and obligations. Processing must also comply with Decree 356/2025/ND-CP and current implementing rules.",
      }),
      description: "Luật Bảo vệ dữ liệu cá nhân 2025 (Luật số 91/2025/QH15), có hiệu lực 01-01-2026; Nghị định 356/2025/NĐ-CP quy định chi tiết (nguồn bổ sung: https://congbao.chinhphu.vn/van-ban/nghi-dinh-so-356-2025-nd-cp-468371.htm). Nghị định 13/2023/NĐ-CP hết hiệu lực từ 01-01-2026 theo Điều 42 khoản 2 Nghị định 356/2025/NĐ-CP.",
      legal_document_name: "Luật Bảo vệ dữ liệu cá nhân 2025 (Luật số 91/2025/QH15)",
      article_reference: "Điều 9 khoản 1-3; Điều 11 khoản 1",
      page_reference: "Trang 6; Trang 7",
      original_quote: "Điều 9 khoản 1: “Sự đồng ý của chủ thể dữ liệu cá nhân là việc chủ thể dữ liệu cá nhân cho phép xử lý dữ liệu cá nhân của mình, trừ trường hợp pháp luật có quy định khác.”\n\nĐiều 9 khoản 2: “Sự đồng ý của chủ thể dữ liệu cá nhân chỉ có hiệu lực khi dựa trên sự tự nguyện và biết rõ các thông tin sau đây: a) Loại dữ liệu cá nhân được xử lý, mục đích xử lý dữ liệu cá nhân; b) Bên kiểm soát dữ liệu cá nhân hoặc bên kiểm soát và xử lý dữ liệu cá nhân; c) Các quyền, nghĩa vụ của chủ thể dữ liệu cá nhân.”\n\nĐiều 9 khoản 3: “Sự đồng ý của chủ thể dữ liệu cá nhân được thể hiện bằng phương thức rõ ràng, cụ thể, có thể in, sao chép bằng văn bản, bao gồm cả dưới dạng điện tử hoặc định dạng kiểm chứng được.”\n\nĐiều 11 khoản 1: “Dữ liệu cá nhân được thu thập phải được sự đồng ý của chủ thể dữ liệu cá nhân trước khi thu thập, trừ trường hợp pháp luật có quy định khác.”",
      official_url: "https://vanban.chinhphu.vn/?pageid=27160&docid=214590&classid=1&typegroupid=3",
    },
{
      group_code: 'GRP-OHS',
      standard_code: 'VN-ATLD-D21',
      name: 'Khám sức khỏe định kỳ cho người lao động',
      jurisdiction: 'VN',
      priority_level: 1,
      content_i18n: JSON.stringify({
        vi: 'Người sử dụng lao động phải tổ chức khám sức khỏe cho người lao động theo tần suất và yêu cầu của pháp luật về an toàn, vệ sinh lao động; nhóm làm nghề, công việc nặng nhọc, độc hại, nguy hiểm hoặc đặc biệt nặng nhọc, độc hại, nguy hiểm và nhóm lao động đặc thù phải được khám theo chế độ tương ứng.',
        en: 'Employers must arrange occupational health examinations at the frequency and under the conditions required by occupational safety and health law; workers in arduous, hazardous, dangerous, or specially hazardous jobs and other protected groups are subject to the applicable examination requirements.',
      }),
      description: 'Luật An toàn, vệ sinh lao động 2015 - Điều 21. Cần đối chiếu văn bản hướng dẫn hiện hành trước khi áp dụng tần suất khám cụ thể.',
      legal_document_name: 'Luật An toàn, vệ sinh lao động 2015 (Luật số 84/2015/QH13)',
      article_reference: 'Điều 21',
      page_reference: "Trang 16",
      original_quote: "Điều 21: “1. Hằng năm, người sử dụng lao động phải tổ chức khám sức khỏe ít nhất một lần cho người lao động; đối với người lao động làm nghề, công việc nặng nhọc, độc hại, nguy hiểm hoặc đặc biệt nặng nhọc, độc hại, nguy hiểm, người lao động là người khuyết tật, người lao động chưa thành niên, người lao động cao tuổi được khám sức khỏe ít nhất 06 tháng một lần; 2. Khi khám sức khỏe theo quy định tại khoản 1 Điều này, lao động nữ phải được khám chuyên khoa phụ sản, người làm việc trong môi trường lao động tiếp xúc với các yếu tố có nguy cơ gây bệnh nghề nghiệp phải được khám phát hiện bệnh nghề nghiệp; 3. Người sử dụng lao động tổ chức khám sức khỏe cho người lao động trước khi bố trí làm việc và trước khi chuyển sang làm nghề, công việc nặng nhọc, độc hại, nguy hiểm hơn hoặc sau khi bị tai nạn lao động, bệnh nghề nghiệp đã phục hồi sức khỏe, tiếp tục trở lại làm việc, trừ trường hợp đã được Hội đồng y khoa khám giám định mức suy giảm khả năng lao động; 4. Người sử dụng lao động tổ chức khám sức khỏe cho người lao động khám phát hiện bệnh nghề nghiệp tại cơ sở khám bệnh, chữa bệnh bảo đảm yêu cầu, điều kiện chuyên môn kỹ thuật; 5. Người sử dụng lao động đưa người lao động được chẩn đoán mắc bệnh nghề nghiệp đến cơ sở khám bệnh, chữa bệnh đủ điều kiện chuyên môn kỹ thuật để điều trị theo phác đồ điều trị bệnh nghề nghiệp do Bộ trưởng Bộ Y tế quy định; 6. Chi phí cho hoạt động khám sức khỏe, khám phát hiện bệnh nghề nghiệp, điều trị bệnh nghề nghiệp cho người lao động do người sử dụng lao động chi trả quy định tại các khoản 1, 2, 3 và 5 Điều này được hạch toán vào chỉ phí được trừ khi xác định thu nhập chịu thuế theo Luật thuế thu nhập doanh nghiệp và hạch toán vào chi phí hoạt động thường xuyên đối với cơ quan hành chính, đơn vị sự nghiệp không có hoạt động dịch vụ.”",
      official_url: 'https://vanban.chinhphu.vn/?classid=1&docid=180606&pageid=27160',
    }
  ];

  // =================================================================
  // KIỂM TRA TĨNH MASTER DATA TRƯỚC KHI UPSERT (DATA INTEGRITY CHECK)
  // Bảo đảm 100% tuân thủ Prisma Schema (@db.NVarChar limits, Uniqueness, Foreign Keys)
  // =================================================================
  const seenCodes = new Set<string>();
  const validationErrors: string[] = [];

  for (const std of standardsData) {
    if (!std.standard_code || std.standard_code.trim() === '') {
      validationErrors.push(`[Thiếu standard_code] Tiêu chuẩn "${std.name}" không có standard_code.`);
    } else if (seenCodes.has(std.standard_code)) {
      validationErrors.push(`[Trùng standard_code] Mã "${std.standard_code}" bị trùng lặp.`);
    } else {
      seenCodes.add(std.standard_code);
    }

    if (!groupMap[std.group_code]) {
      validationErrors.push(`[group_code không tồn tại] Tiêu chuẩn ${std.standard_code} tham chiếu nhóm "${std.group_code}" không có trong groupMap.`);
    }

    if (std.article_reference && std.article_reference.length > 100) {
      validationErrors.push(`[Vượt giới hạn 100 ký tự] ${std.standard_code} - article_reference dài ${std.article_reference.length} ký tự: "${std.article_reference}".`);
    }

    if (std.page_reference && std.page_reference.length > 50) {
      validationErrors.push(`[Vượt giới hạn 50 ký tự] ${std.standard_code} - page_reference dài ${std.page_reference.length} ký tự: "${std.page_reference}".`);
    }

    if (std.legal_document_name && std.legal_document_name.length > 255) {
      validationErrors.push(`[Vượt giới hạn 255 ký tự] ${std.standard_code} - legal_document_name dài ${std.legal_document_name.length} ký tự.`);
    }

    if (std.official_url && std.official_url.length > 500) {
      validationErrors.push(`[Vượt giới hạn 500 ký tự] ${std.standard_code} - official_url dài ${std.official_url.length} ký tự.`);
    }

    try {
      const parsed = JSON.parse(std.content_i18n || '{}');
      if (!parsed.vi || !parsed.en) {
        validationErrors.push(`[Thiếu song ngữ vi/en] ${std.standard_code} - content_i18n thiếu trường 'vi' hoặc 'en'.`);
      }
    } catch {
      validationErrors.push(`[Lỗi định dạng JSON] ${std.standard_code} - content_i18n không phải là chuỗi JSON hợp lệ.`);
    }
  }

  if (validationErrors.length > 0) {
    console.error('❌ PHÁT HIỆN LỖI DỮ LIỆU MASTER DATA:');
    for (const err of validationErrors) {
      console.error('  - ' + err);
    }
    throw new Error(`Master Data Validation thất bại với ${validationErrors.length} lỗi.`);
  }
  console.log(`✅ Đã kiểm tra tính toàn vẹn: 100% đạt chuẩn (${standardsData.length} tiêu chuẩn, không trùng lặp, đúng giới hạn schema).`);

  const allStandardIds: number[] = [];
  const stdInfoList: { id: number; group_code: string; standard_code: string }[] = [];

  for (const std of standardsData) {
    const groupId = groupMap[std.group_code];
    const savedStd = await prisma.standards.upsert({
      where: { standard_code: std.standard_code },
      update: {
        group_id: groupId,
        name: std.name,
        jurisdiction: std.jurisdiction,
        priority_level: std.priority_level,
        content_i18n: std.content_i18n,
        description: std.description,
        legal_document_name: std.legal_document_name,
        article_reference: std.article_reference,
        page_reference: std.page_reference,
        original_quote: std.original_quote,
        official_url: std.official_url,
        is_active: true,
      },
      create: {
        group_id: groupId,
        standard_code: std.standard_code,
        name: std.name,
        jurisdiction: std.jurisdiction,
        priority_level: std.priority_level,
        content_i18n: std.content_i18n,
        description: std.description,
        legal_document_name: std.legal_document_name,
        article_reference: std.article_reference,
        page_reference: std.page_reference,
        original_quote: std.original_quote,
        official_url: std.official_url,
        created_by: null, // NULL = Tiêu chuẩn gốc cố định của hệ thống
        is_active: true,
      },
    });
    allStandardIds.push(savedStd.id);
    stdInfoList.push({ id: savedStd.id, group_code: std.group_code, standard_code: std.standard_code });
  }
  console.log(`✅ 5. Đã nạp ${standardsData.length} Tiêu chuẩn gốc cố định (Song ngữ VI-EN) kèm nguồn pháp lý & link tra cứu.`);

  // =================================================================
  // 6. NẠP DANH MỤC NGÀNH NGHỀ & LOẠI HỢP ĐỒNG (CATEGORIES)
  // =================================================================
  const categoriesData = [
    // --- Nhóm Ngành nghề (Industry) cho Bảng Suppliers ---
    {
      category_type: 'Industry',
      name: 'Dệt may & Da giày',
      description: 'Các nhà máy gia công may mặc, dệt nhuộm, sản xuất giày dép xuất khẩu',
    },
    {
      category_type: 'Industry',
      name: 'Điện tử & Bán dẫn',
      description: 'Các nhà cung cấp linh kiện điện tử, bo mạch, lắp ráp thiết bị công nghệ',
    },
    {
      category_type: 'Industry',
      name: 'Hóa chất, Nhựa & Bao bì',
      description: 'Các cơ sở sản xuất hạt nhựa, hóa chất công nghiệp, in ấn và đóng gói bao bì',
    },
    {
      category_type: 'Industry',
      name: 'Vận tải, Kho bãi & Dịch vụ',
      description: 'Các đơn vị logistics, vận chuyển, bảo hiểm và dịch vụ phụ trợ chuỗi cung ứng',
    },

    // --- Nhóm Loại Hợp đồng (Contract_Type) cho Bảng Documents ---
    {
      category_type: 'Contract_Type',
      name: 'Hợp đồng Gia công & Sản xuất',
      description: 'Hợp đồng thuê gia công, sản xuất hàng hóa công nghiệp theo đơn đặt hàng',
    },
    {
      category_type: 'Contract_Type',
      name: 'Hợp đồng Mua bán Hàng hóa & Nguyên vật liệu',
      description: 'Hợp đồng cung ứng nguyên vật liệu thô, linh kiện, hóa chất, máy móc',
    },
    {
      category_type: 'Contract_Type',
      name: 'Hợp đồng Dịch vụ, Vận tải & Bảo hiểm',
      description: 'Hợp đồng dịch vụ logistics, kho bãi, bảo hiểm thương mại, xử lý chất thải',
    },
    {
      category_type: 'Contract_Type',
      name: 'Hợp đồng Cung ứng Lao động & Nhân sự',
      description: 'Hợp đồng cho thuê lại lao động, dịch vụ bảo vệ, vệ sinh công nghiệp',
    },
    {
      category_type: 'Contract_Type',
      name: 'Hợp đồng Thương mại Đa dụng (Mặc định)',
      description: 'Áp dụng mặc định toàn bộ bộ tiêu chuẩn gốc cho mọi loại hợp đồng khác',
    },
  ];

  const industryMap: Record<string, number> = {};
  const contractTypeMap: Record<string, number> = {};

  for (const cat of categoriesData) {
    let existingCat = await prisma.categories.findFirst({
      where: { category_type: cat.category_type, name: cat.name },
    });

    if (!existingCat) {
      existingCat = await prisma.categories.create({
        data: {
          category_type: cat.category_type,
          name: cat.name,
          description: cat.description,
          is_active: true,
        },
      });
    } else {
      existingCat = await prisma.categories.update({
        where: { id: existingCat.id },
        data: { description: cat.description, is_active: true },
      });
    }

    if (cat.category_type === 'Industry') {
      industryMap[cat.name] = existingCat.id;
    } else if (cat.category_type === 'Contract_Type') {
      contractTypeMap[cat.name] = existingCat.id;
    }
  }

  // Ánh xạ toàn bộ tiêu chuẩn đang có cho tất cả loại hợp đồng.
// Việc xác định tiêu chuẩn nào thực sự liên quan sẽ do AI đối chiếu
// với nội dung và bằng chứng trong hợp đồng.

for (const [typeName, catId] of Object.entries(contractTypeMap)) {
  for (const std of stdInfoList) {
    await prisma.category_Standards.upsert({
      where: {
        category_id_standard_id: {
          category_id: catId,
          standard_id: std.id,
        },
      },
      update: {},
      create: {
        category_id: catId,
        standard_id: std.id,
      },
    });
  }
}
  console.log('✅ 6. Đã nạp 9 Danh mục và ánh xạ tiêu chuẩn logic theo từng loại hợp đồng.');

  // =================================================================
  // 7. NẠP 15 NHÀ CUNG CẤP MẪU (SUPPLIERS) THEO ĐÚNG CÁC NGÀNH NGHỀ
  // =================================================================
  const suppliersData = [
    {
      company_name: 'CÔNG TY TNHH DỊCH VỤ KỸ THUẬT & VỆ SINH HOÀN MỸ',
      tax_code: '0315544332',
      industry_id: industryMap['Vận tải, Kho bãi & Dịch vụ'],
      contact_email: 'contact@hoanmy-tech.vn',
      contact_phone: '0938776655',
      address: 'Số 124 Điện Biên Phủ, Phường 15, Quận Bình Thạnh, TP. Hồ Chí Minh',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY TNHH HÓA CHẤT & BAO BÌ ĐẠI NAM',
      tax_code: '3602345671',
      industry_id: industryMap['Hóa chất, Nhựa & Bao bì'],
      contact_email: 'contact@dainampack.vn',
      contact_phone: '0913445566',
      address: 'Đường số 3, KCN Biên Hòa 2, Phường An Bình, TP. Biên Hòa, Đồng Nai',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY CỔ PHẦN DỆT MAY XUẤT KHẨU HOÀNG GIA',
      tax_code: '3601998877',
      industry_id: industryMap['Dệt may & Da giày'],
      contact_email: 'hr@hoanggiatextile.vn',
      contact_phone: '02513889900',
      address: 'Đường số 5, KCN Amata, Phường Long Bình, TP. Biên Hòa, Đồng Nai',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY CỔ PHẦN KHOÁNG SẢN & LINH KIỆN BẮC VIỆT',
      tax_code: '0108899112',
      industry_id: industryMap['Điện tử & Bán dẫn'],
      contact_email: 'info@bacviet-semicon.vn',
      contact_phone: '0945112233',
      address: 'Khu công nghiệp Bắc Thăng Long, TP. Hà Nội',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY TNHH VẬT LIỆU XÂY DỰNG THÉP MIỀN NAM',
      tax_code: '3501122334',
      industry_id: industryMap['Vận tải, Kho bãi & Dịch vụ'],
      contact_email: 'sales@thepmiennam.com.vn',
      contact_phone: '02543889900',
      address: 'Khu công nghiệp Phú Mỹ 1, Thị xã Phú Mỹ, Tỉnh Bà Rịa - Vũng Tàu',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY TNHH MAY MẶC PHONG PHÚ',
      tax_code: '0301122331',
      industry_id: industryMap['Dệt may & Da giày'],
      contact_email: 'contact@phongphutextile.vn',
      contact_phone: '02838383838',
      address: 'Đường Tăng Nhơn Phú, Phường Phước Long B, TP. Thủ Đức, TP. Hồ Chí Minh',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY CỔ PHẦN BÁN DẪN SÀI GÒN (SGS)',
      tax_code: '0314455667',
      industry_id: industryMap['Điện tử & Bán dẫn'],
      contact_email: 'info@saigonsemi.com',
      contact_phone: '02837776666',
      address: 'Lô T2, Đường D1, Khu Công Nghệ Cao, TP. Thủ Đức, TP. Hồ Chí Minh',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY TNHH NHỰA & BAO BÌ BÌNH MINH SÁNG',
      tax_code: '3701188992',
      industry_id: industryMap['Hóa chất, Nhựa & Bao bì'],
      contact_email: 'sales@binhminhplastic.vn',
      contact_phone: '02743777888',
      address: 'KCN Sóng Thần 2, Dĩ An, Bình Dương',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY CỔ PHẦN LOGISTICS VẬN TẢI MIỀN ĐÔNG',
      tax_code: '3603344558',
      industry_id: industryMap['Vận tải, Kho bãi & Dịch vụ'],
      contact_email: 'dispatch@miendonglogistics.vn',
      contact_phone: '02513666777',
      address: 'Quốc lộ 51, Phường Long Bình Tân, TP. Biên Hòa, Đồng Nai',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY TNHH ĐIỆN TỬ VIỄN THÔNG VN-SING',
      tax_code: '3702233446',
      industry_id: industryMap['Điện tử & Bán dẫn'],
      contact_email: 'support@vnsing-tech.com',
      contact_phone: '02743555444',
      address: 'KCN VSIP 2, Phường Hòa Phú, TP. Thủ Dầu Một, Bình Dương',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY CỔ PHẦN DA GIÀY BIÊN HÒA',
      tax_code: '3600998811',
      industry_id: industryMap['Dệt may & Da giày'],
      contact_email: 'hr@bienhoashoes.vn',
      contact_phone: '02513555111',
      address: 'Khu công nghiệp Biên Hòa 1, TP. Biên Hòa, Đồng Nai',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY TNHH BAO BÌ GIẤY TÂN BÌNH',
      tax_code: '0305566778',
      industry_id: industryMap['Hóa chất, Nhựa & Bao bì'],
      contact_email: 'contact@tanbinhpaper.vn',
      contact_phone: '02838111222',
      address: 'Khu công nghiệp Tân Bình, Quận Tân Phú, TP. Hồ Chí Minh',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY TNHH DỊCH VỤ BẢO VỆ AN NINH LONG BÌNH',
      tax_code: '3604455662',
      industry_id: industryMap['Vận tải, Kho bãi & Dịch vụ'],
      contact_email: 'security@longbinhsec.vn',
      contact_phone: '02513444333',
      address: 'Đường Bùi Văn Hòa, Phường Long Bình, TP. Biên Hòa, Đồng Nai',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY CỔ PHẦN KHO BÃI NGOẠI QUAN ĐỒNG NAI',
      tax_code: '3602211449',
      industry_id: industryMap['Vận tải, Kho bãi & Dịch vụ'],
      contact_email: 'warehouse@dn-logistics.vn',
      contact_phone: '02513222333',
      address: 'Khu công nghiệp Nhơn Trạch 3, Đồng Nai',
      risk_score: 100,
    },
    {
      company_name: 'CÔNG TY TNHH HÓA CHẤT CÔNG NGHIỆP MIỀN NAM',
      tax_code: '0307788995',
      industry_id: industryMap['Hóa chất, Nhựa & Bao bì'],
      contact_email: 'info@southchem.com.vn',
      contact_phone: '02838999888',
      address: 'Khu chế xuất Linh Trung, TP. Thủ Đức, TP. Hồ Chí Minh',
      risk_score: 100,
    },
  ];

  const supplierMap: Record<string, number> = {};
  for (const sup of suppliersData) {
    const savedSup = await prisma.suppliers.upsert({
      where: { tax_code: sup.tax_code },
      update: {
        company_name: sup.company_name,
        industry_id: sup.industry_id,
        contact_email: sup.contact_email,
        contact_phone: sup.contact_phone,
        address: sup.address,
      },
      create: sup,
    });
    supplierMap[sup.tax_code] = savedSup.id;
  }
  console.log('✅ 7. Đã nạp 15 Nhà cung cấp mẫu.');

  // =================================================================
  // 8. NẠP CẤU HÌNH HỆ THỐNG (SYSTEM_CONFIGS)
  // =================================================================
  const systemConfigsData = [
    {
      config_key: 'GEMINI_API_KEY',
      config_value: '', // Để trống hoặc điền sẵn key của bạn
      description: 'Khóa API Gemini bản quyền của doanh nghiệp (để trống sẽ dùng .env)',
    },
    {
      config_key: 'AI_MODEL_NAME',
      config_value: 'gemini-2.5-flash',
      description: 'Mô hình AI mặc định dùng để phân tích và rà soát hợp đồng PDF',
    },
    {
      config_key: 'AI_STRICT_RULE_MODE',
      config_value: 'true',
      description: 'Nguyên tắc pháp lý: Áp dụng tiêu chuẩn khắt khe hơn khi có mâu thuẫn giữa RBA và Luật địa phương',
    },
    {
      config_key: 'DATA_MASKING_ENABLED',
      config_value: 'true',
      description: 'Tự động ẩn danh CCCD, Mã số thuế thành [REDACTED] trước khi gửi dữ liệu cho AI',
    },
    {
      config_key: 'MAX_UPLOAD_SIZE_MB',
      config_value: '20',
      description: 'Dung lượng file hợp đồng PDF tải lên tối đa (MB)',
    },
    {
      config_key: 'DEFAULT_RISK_SCORE',
      config_value: '100',
      description: 'Điểm an toàn khởi tạo mặc định cho mỗi nhà cung ứng mới',
    },
    {
      config_key: 'PENALTY_HIGH_RISK',
      config_value: '10',
      description: 'Số điểm bị trừ khi Quản lý phê duyệt 1 lỗi vi phạm mức độ Nghiêm trọng (High)',
    },
    {
      config_key: 'PENALTY_MEDIUM_RISK',
      config_value: '5',
      description: 'Số điểm bị trừ khi Quản lý phê duyệt 1 lỗi vi phạm mức độ Trung bình (Medium)',
    },
    {
      config_key: 'PENALTY_LOW_RISK',
      config_value: '2',
      description: 'Số điểm bị trừ khi Quản lý phê duyệt 1 lỗi vi phạm mức độ Thấp (Low)',
    },
    {
      config_key: 'MAX_LOGIN_ATTEMPTS',
      config_value: '5',
      description: 'Số lần nhập sai mật khẩu tối đa trước khi tạm khóa tài khoản (Chống Brute-force)',
    },
    {
      config_key: 'ACCOUNT_LOCK_MINUTES',
      config_value: '15',
      description: 'Thời gian tạm khóa tài khoản khi đăng nhập sai quá số lần quy định (Phút)',
    },
  ];

  for (const cfg of systemConfigsData) {
    await prisma.system_Configs.upsert({
      where: { config_key: cfg.config_key },
      update: { config_value: cfg.config_value, description: cfg.description },
      create: cfg,
    });
  }
  console.log('✅ 8. Đã nạp 10 Tham số cấu hình hệ thống (System_Configs).');

  // =================================================================
  // 9. NẠP NGƯỠNG RỦI RO (RISK_THRESHOLDS)
  // =================================================================
  const thresholdsData = [
    { level_name: 'Safe', min_score: 80, max_score: 100, color_code: '#10B981' },
    { level_name: 'Warning', min_score: 50, max_score: 79, color_code: '#F59E0B' },
    { level_name: 'Danger', min_score: 0, max_score: 49, color_code: '#EF4444' },
  ];

  for (const th of thresholdsData) {
    const existingTh = await prisma.risk_Thresholds.findFirst({
      where: { level_name: th.level_name },
    });

    if (!existingTh) {
      await prisma.risk_Thresholds.create({ data: th });
    } else {
      await prisma.risk_Thresholds.update({
        where: { id: existingTh.id },
        data: { min_score: th.min_score, max_score: th.max_score, color_code: th.color_code },
      });
    }
  }
  console.log('✅ 9. Đã nạp 3 Ngưỡng rủi ro (Safe, Warning, Danger).');

  // =================================================================
  // 10. NẠP NGƯỠNG KIỂM SOÁT CHẤT LƯỢNG SQA (SQA_THRESHOLDS)
  // =================================================================
  const sqaThresholdsData = [
    {
      metric_code: 'ANALYSIS_FAILURE_RATE',
      warning_value: 2.0,
      critical_value: 5.0,
      comparison_operator: '>',
      minimum_sample_size: 20,
      description: 'Tỷ lệ phân tích hợp đồng thất bại (> 2% cảnh báo, > 5% nghiêm trọng)',
    },
    {
      metric_code: 'ANALYSIS_SUCCESS_RATE',
      warning_value: 95.0,
      critical_value: 90.0,
      comparison_operator: '<',
      minimum_sample_size: 20,
      description: 'Tỷ lệ phân tích hợp đồng thành công (< 95% cảnh báo, < 90% nghiêm trọng)',
    },
    {
      metric_code: 'HUMAN_REVIEW_COVERAGE',
      warning_value: 80.0,
      critical_value: 60.0,
      comparison_operator: '<',
      minimum_sample_size: 20,
      description: 'Độ bao phủ xác minh của con người (< 80% cảnh báo, < 60% nghiêm trọng)',
    },
    {
      metric_code: 'REJECTION_RATE',
      warning_value: 10.0,
      critical_value: 20.0,
      comparison_operator: '>',
      minimum_sample_size: 20,
      description: 'Tỷ lệ cảnh báo bị bác bỏ (> 10% cảnh báo, > 20% nghiêm trọng)',
    },
    {
      metric_code: 'EVIDENCE_COMPLETENESS',
      warning_value: 95.0,
      critical_value: 85.0,
      comparison_operator: '<',
      minimum_sample_size: 20,
      description: 'Tỷ lệ phát hiện có bằng chứng đầy đủ (< 95% cảnh báo, < 85% nghiêm trọng)',
    },
    {
      metric_code: 'STUCK_ANALYSIS_TIMEOUT_MINUTES',
      warning_value: 10.0,
      critical_value: 15.0,
      comparison_operator: '>',
      minimum_sample_size: 1,
      description: 'Thời gian tối đa tài liệu ở trạng thái Analyzing (> 10 phút cảnh báo, > 15 phút treo)',
    },
  ];

  for (const item of sqaThresholdsData) {
    await prisma.sQA_Thresholds.upsert({
      where: { metric_code: item.metric_code },
      update: {
        warning_value: item.warning_value,
        critical_value: item.critical_value,
        comparison_operator: item.comparison_operator,
        minimum_sample_size: item.minimum_sample_size,
        description: item.description,
      },
      create: item,
    });
  }
  console.log('✅ 10. Đã nạp 6 Ngưỡng kiểm soát chất lượng SQA (SQA_Thresholds).');
  console.log('🎉 HOÀN TẤT SEED DATABASE! Toàn bộ dữ liệu gốc đã sẵn sàng 100%.');
}

main()
  .catch((e) => {
    console.error('❌ Lỗi khi chạy Seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });