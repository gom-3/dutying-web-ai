import {vi as generatedVi} from '../i18n/resources.generated';
import {constraintRuleHelpVi} from './constraint-rule-help';
import {type TLocale} from './ko';

export const vi = {
    ...generatedVi,
    scheduleFinalValidation: {
        title: 'Kiểm tra trước khi xác nhận',
        summary: 'Có {{emptyCount}} ô trống và {{violationCount}} vi phạm điều kiện lịch trực.',
        description: 'Kiểm tra chi tiết rồi xác nhận như hiện tại hoặc quay lại chỉnh sửa.',
        edit: 'Quay lại chỉnh sửa',
        confirm: 'Xác nhận như hiện tại',
        reviewStaffingException: 'Xem lại các ngoại lệ đã duyệt',
        confirmStaffingException: 'Xác nhận với ngoại lệ đã duyệt',
        staffingExceptionApproved: 'Ngoại lệ đã duyệt cho tháng này',
        staffingExceptionDescription:
            'Bạn có thể xác nhận lịch trực này với các ngoại lệ về nhân sự đã duyệt. Các quy định về nhân sự của khoa vẫn có hiệu lực.',
        staffingExceptionBlocked:
            'Không thể xác nhận lịch trực này với các ngoại lệ đã duyệt. Hãy kiểm tra lịch đã duyệt, các điều kiện bắt buộc còn lại và ô trống.',
        failed: 'Không thể hoàn tất kiểm tra trước khi xác nhận. Vui lòng thử lại.',
    },
    widget: {
        ...generatedVi.widget,
        wardChat: {
            ...generatedVi.widget.wardChat,
            enableAlertAria: 'Bật thông báo tin nhắn mới trong trò chuyện khoa',
            disableAlertAria: 'Tắt thông báo tin nhắn mới trong trò chuyện khoa',
            alertOnTooltip: 'Thông báo tin nhắn mới đang bật',
            alertOffTooltip: 'Thông báo tin nhắn mới đang tắt',
            previewOpenAria: 'Mở tin nhắn mới từ {{sender}}: {{text}}',
            unknownSender: 'Trò chuyện khoa',
            emptyPreview: 'Có tin nhắn mới.',
            photoPreview: 'Đã gửi một ảnh.',
            addImageAria: 'Thêm ảnh',
            addImageTitle: 'Thêm ảnh',
            removeImageAria: 'Xóa ảnh {{name}}',
            removeImageTitle: 'Xóa ảnh',
            imageUploadingAria: 'Đang tải ảnh lên',
            imagePreviewAria: 'Xem trước ảnh {{index}}/{{total}}',
            imagePreviewTitle: 'Xem trước ảnh',
            closeImagePreviewAria: 'Đóng xem trước ảnh',
            imageFallbackName: 'Ảnh',
            toast: {
                ...generatedVi.widget.wardChat.toast,
                imageUploadFailed: 'Không thể tải ảnh lên. Vui lòng thử lại.',
                maxImageCount: 'Bạn có thể gửi tối đa {{count}} ảnh.',
                maxImageSize: 'Ảnh phải có dung lượng không quá {{size}}MB.',
                imageOnly: 'Chỉ có thể tải lên tệp ảnh.',
            },
        },
    },
    page: {
        ...generatedVi.page,
        login: {
            ...generatedVi.page.login,
            lineContinue: 'Tiếp tục với LINE',
            lineStart: 'Bắt đầu với LINE',
        },
        notifications: {
            openAria: 'Mở thông báo',
            panelAria: 'Danh sách thông báo',
            title: 'Thông báo',
            unreadCount: '{{count}} thông báo chưa đọc',
            unreadShort: 'Chưa đọc {{count}}',
            justNow: 'Vừa xong',
            minutesAgo: '{{count}} phút trước',
            hoursAgo: '{{count}} giờ trước',
            loadFailed: 'Không thể tải thông báo.',
            retry: 'Thử lại',
            empty: 'Không có thông báo mới.',
        },
        profile: {
            ...generatedVi.page.profile,
            birthDate: 'Ngày sinh',
            validation: {
                ...generatedVi.page.profile.validation,
                birthDateInvalid: 'Nhập ngày từ 1900-01-01 đến hôm nay.',
            },
        },
        member: {
            ...generatedVi.page.member,
            detail: {
                ...generatedVi.page.member.detail,
                shiftRatio: 'Tỷ lệ ca hằng tháng',
                shiftRatioHelpAria: 'Hướng dẫn tỷ lệ ca hằng tháng',
                shiftRatioHint: 'Điều chỉnh số ngày mục tiêu hằng tháng cho các ca D/E/N/O có thể làm',
                shiftRatioEmpty: 'Chọn ca D/E/N/O có thể làm để đặt tỷ lệ',
                shiftRatioInputAria: 'Số ngày ca hằng tháng cho {{shiftName}}',
                shiftRatioReset: 'Mở rộng tỷ lệ ca hằng tháng',
            },
        },
        makeShift: {
            ...generatedVi.page.makeShift,
            aiRefill: {
                ...generatedVi.page.makeShift.aiRefill,
                adjust: {
                    title: 'Bạn có thể nói như thế này',
                    dialog: {
                        title: 'Tạo lại như thế nào?',
                        description:
                            'Bạn có thể tạo lại luôn, hoặc nói bằng một câu điều muốn thay đổi.\nYêu cầu đã nói sẽ giữ suốt tháng này và cũng áp dụng cho lần tạo sau.',
                        regenerate: 'Tạo lại',
                        close: 'Đóng',
                    },
                    examplesMore: 'Xem thêm ví dụ',
                    examplesLess: 'Thu gọn',
                    inputHint: 'Nói được trong điều kiện ràng buộc thì nói ở đây cũng được. Thêm tên, ca (D/E/N/O) và số sẽ chính xác hơn.',
                    examples: {
                        clusterOn: 'Xếp các ca liền nhau và cho nghỉ hai ngày liên tiếp',
                        clusterOff: 'Giảm số ngày làm liên tiếp và chia ngày nghỉ ra',
                        offBalance: 'Cho số ngày nghỉ giữa các điều dưỡng đều hơn',
                        seniorityMix: 'Đừng dồn điều dưỡng mới vào một ca, hãy trộn kinh nghiệm',
                        maxConsecutiveDay: 'Ca ngày tối đa 4 ngày liên tiếp',
                        maxConsecutiveNight: 'Ca đêm tối đa 3 ngày liên tiếp',
                        maxConsecutiveWork: 'Làm tối đa 5 ngày liên tiếp rồi cho nghỉ',
                        offAfterNight: 'Sau đợt ca đêm cho nghỉ hai ngày',
                        noIsolatedOff: 'Đừng nghỉ lẻ một ngày, hãy cho nghỉ ít nhất hai ngày liền',
                        forbidNightThenDay: 'Không xếp ca ngày ngay sau ca đêm',
                        forbidEveningThenDay: 'Tránh ca ngày ngay sau ca chiều',
                        monthlyNightCap: 'Mỗi người tối đa 6 ca đêm trong tháng',
                        weekendCap: 'Mỗi người tối đa 3 ca cuối tuần',
                        nurseAvoidShift: 'Tháng này đừng xếp ca chiều cho ○○',
                        nurseForbidWeekend: 'Đừng xếp ca cuối tuần cho ○○',
                        pairNotSameShift: 'Đừng xếp ○○ và △△ cùng một ca',
                        pairSameShift: '○○ phải làm cùng ngày và cùng ca với △△',
                        nightKeeper: 'Tháng này ○○ chuyên ca đêm, đúng 12 ca đêm',
                        pregnancyWeekdayDay: 'Tháng này điều dưỡng mang thai ○○ chỉ làm ca ngày trong tuần',
                        returnNoNight: 'Tháng này điều dưỡng ○○ mới trở lại chỉ làm ca ngày và chiều, không làm đêm',
                        precepteeNotAlone: 'Đừng để điều dưỡng mới ○○ trực ca đêm một mình',
                        chargeCoverage: 'Mỗi ca đêm phải có ít nhất 1 điều dưỡng phụ trách',
                        combined: 'Sau ca đêm cho nghỉ hai ngày, và ca ngày tối đa 4 ngày liên tiếp',
                    },
                    severity: {
                        SOFT: 'Khuyến nghị',
                        HARD: 'Bắt buộc',
                        label: 'Mức độ của {{label}}',
                    },
                    conditionStatus: {WAITING_FOR_DATA: 'Đang chờ dữ liệu vận hành', INACTIVE_CONDITION: 'Hiện chưa đạt điều kiện'},
                    promote: {
                        title: 'Giữ các quy tắc này cho tháng sau?',
                        description:
                            'Đây là quy tắc bạn đặt bằng câu trong tháng này. Chỉ những mục bạn chọn giữ mới thành điều kiện của khoa, phần còn lại kết thúc trong tháng này.',
                        keep: 'Giữ lại',
                        discard: 'Chỉ tháng này',
                        confirm: 'Xác nhận',
                        cancel: 'Hủy',
                    },
                    monthRuleBadge: 'Quy tắc tháng này',
                    remaining: '"{{label}}" còn {{count}} chỗ chưa đạt.',
                    remainingAction: 'Điều chỉnh mạnh hơn',
                    downgraded: '"{{label}}" đặt là bắt buộc nhưng tháng này chưa đạt hết.',
                    useSuggestion: 'Dùng câu này',
                    applied: 'Đã đổi {{count}} ô.',
                    noChange: 'Không tìm thấy thay đổi phù hợp trong lần chạy này.',
                    failed: 'Không điều chỉnh được. Vui lòng thử lại sau.',
                    notAllowed: 'Tính năng này chưa mở cho tài khoản của bạn.',
                    textInput: {
                        label: 'Yêu cầu điều chỉnh',
                        placeholder: 'VD: Ngày nghỉ đều hơn, và gom ca lại',
                        submit: 'Điều chỉnh',
                        interpreting: 'Đang đọc…',
                    },
                    interpretFailed: 'Không hiểu được câu này. Vui lòng thử lại sau.',
                    lifetime: {
                        MONTH: 'Chỉ tháng này',
                        TEAM: 'Giữ lại',
                    },
                    card: {
                        title: 'Chúng tôi hiểu như sau',
                        empty: 'Không chuyển được thành hướng điều chỉnh. Hãy thử nói về ngày nghỉ, gom ca hoặc kinh nghiệm.',
                        lifetimeLabel: 'Thời hạn của {{label}}',
                        teamHint: 'Có vẻ sẽ dùng lâu dài',
                        assumedBadge: 'Mặc định',
                        assumedTooltip: 'Bạn chưa cho số nên chúng tôi chọn giúp. Nếu khác, hãy nói lại.',
                        cellApplied: 'Đã đặt và ghim {{count}} ô trong bảng',
                        cellNotApplied: 'Không tìm thấy ô đó trong bảng',
                        ruleNote: 'Có thể tạo thành quy tắc — không áp dụng trong lần điều chỉnh này.',
                        apply: 'Áp dụng',
                        cancel: 'Hủy',
                    },
                    requests: {
                        title: '{{count}} yêu cầu tháng này',
                        empty: 'Chưa có yêu cầu nào.',
                        persistNote: 'Tạo lại vẫn giữ các yêu cầu này và áp dụng mỗi lần tự động điền hoặc điều chỉnh.',
                        remove: 'Tắt {{label}}',
                        carriedOver: 'từ tháng trước',
                    },
                    carryOver: {
                        title: 'Tháng trước có những yêu cầu này',
                        description: 'Chọn yêu cầu muốn giữ cho tháng này.',
                        yes: 'Tháng này cũng vậy',
                        no: 'Không',
                        apply: 'Áp dụng',
                        skip: 'Bỏ qua',
                        applied: 'Đã đưa {{count}} yêu cầu vào tháng này.',
                        failed: 'Không đưa vào được. Vui lòng thử lại sau.',
                    },
                },
            },
            calendar: {
                ...generatedVi.page.makeShift.calendar,
                fixCell: 'Cố định',
                unfixCell: 'Bỏ cố định',
                fixCellSuccess: 'Đã cố định ca.',
                unfixCellSuccess: 'Đã bỏ cố định ca.',
                fixedStatusPin: 'Ca cố định',
                requestStatusPin: 'Ca đã đăng ký',
            },
            context: {
                switchToast: 'Đã chuyển đến {{month}}/{{year}} · {{teamName}}.',
            },
            constraints: {
                ...generatedVi.page.makeShift.constraints,
                help: constraintRuleHelpVi,
                toast: {
                    ...generatedVi.page.makeShift.constraints.toast,
                    changedElsewhere: 'Điều kiện đã được thay đổi trong yêu cầu khác. Hãy tải điều kiện mới nhất trước khi sửa lại.',
                    reloadLatest: 'Tải điều kiện mới nhất',
                    duplicateSkipped: 'Điều kiện này đã tồn tại.',
                    staffCountConflict:
                        'Các quy tắc số người cho cùng nhóm, ngày và ca làm mâu thuẫn nhau. Hãy gộp các quy tắc chồng chéo thành một.',
                },
                savedWarnings: {
                    title: 'Đã lưu. Hãy kiểm tra các quy tắc bên dưới.',
                },
                staffCountText: {
                    min: 'Đối với {{target}} vào {{dateScope}}, cần ít nhất {{count}} điều dưỡng cho ca {{shift}}.',
                    max: 'Đối với {{target}} vào {{dateScope}}, có thể phân công tối đa {{count}} điều dưỡng cho ca {{shift}}.',
                    exact: 'Đối với {{target}} vào {{dateScope}}, ca {{shift}} phải có chính xác {{count}} điều dưỡng.',
                },
                category: {
                    ...generatedVi.page.makeShift.constraints.category,
                    workRestStreaks: 'Chuỗi làm việc và nghỉ',
                    nightTransition: 'Ca đêm và chuyển ca',
                    roleCoverage: 'Kỹ năng và vai trò',
                },
                option: {
                    ...generatedVi.page.makeShift.constraints.option,
                    monthlyDayLabel: 'Ngày {{day}} hằng tháng',
                    everyday: 'Mỗi ngày',
                    weekday: 'Ngày thường',
                    weekend: 'Cuối tuần',
                    holiday: 'Ngày lễ',
                    weekendOrHoliday: 'Cuối tuần/ngày lễ',
                    weekdayName: {
                        monday: 'Thứ Hai',
                        tuesday: 'Thứ Ba',
                        wednesday: 'Thứ Tư',
                        thursday: 'Thứ Năm',
                        friday: 'Thứ Sáu',
                        saturday: 'Thứ Bảy',
                        sunday: 'Chủ Nhật',
                    },
                    target: {
                        rotating: 'Điều dưỡng xoay 3 ca',
                        nightDedicated: 'Điều dưỡng chuyên ca đêm',
                    },
                    staffCountOperator: {
                        min: 'Tối thiểu',
                        max: 'Tối đa',
                        exact: 'Chính xác',
                    },
                },
                templates: {
                    CORE_MAX_CONTINUOUS_WORK: {
                        label: 'Điều kiện cơ bản quan trọng',
                        sentence: '{target} có thể làm việc liên tiếp tối đa {count} ngày',
                    },
                    CORE_MIN_NIGHT_INTERVAL: {
                        label: 'Điều kiện cơ bản quan trọng',
                        sentence: '{target} cần cách nhau ít nhất {count} ngày giữa các ca N',
                    },
                    CORE_MAX_CONTINUOUS_NIGHT: {
                        label: 'Điều kiện cơ bản quan trọng',
                        sentence: '{target} chỉ được làm tối đa {count} ca N liên tiếp',
                    },
                    CORE_MIN_CONTINUOUS_NIGHT: {
                        label: 'Điều kiện ca đêm và chuyển ca',
                        sentence: '{target} làm ít nhất {count} ca N liên tiếp',
                    },
                    CORE_MIN_OFF_AFTER_NIGHT: {
                        label: 'Điều kiện cơ bản quan trọng',
                        sentence: '{target} cần ít nhất {count} ngày nghỉ sau ca N',
                    },
                    CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF: {
                        label: 'Điều kiện cơ bản quan trọng',
                        sentence: '{target} không được làm ca N vào ngày trước ngày nghỉ đã đăng ký',
                    },
                    STAFF_COUNT_BY_SHIFT: {
                        label: 'Điều kiện nhân sự',
                        sentence: 'Đối với {target} vào {dateScope}, ca {shift} phải có {operator} {count} người',
                    },
                    MIN_STAFF_BY_SHIFT: {
                        label: 'Điều kiện nhân sự',
                        sentence: 'Ca {shift} cần ít nhất {count} người',
                    },
                    MAX_STAFF_BY_SHIFT: {
                        label: 'Điều kiện nhân sự',
                        sentence: 'Ca {shift} được xếp tối đa {count} người',
                    },
                    MIN_STAFF_BY_DATE_SHIFT: {
                        label: 'Điều kiện nhân sự',
                        sentence: 'Ngày {date} hằng tháng, ca {shift} cần ít nhất {count} người',
                    },
                    MIN_STAFF_WEEKEND_HOLIDAY_SHIFT: {
                        label: 'Điều kiện nhân sự',
                        sentence: 'Cuối tuần và ngày lễ, ca {shift} cần ít nhất {count} người',
                    },
                    MAX_CONSECUTIVE_WORK_DAYS: {
                        label: 'Điều kiện làm việc-nghỉ',
                        sentence: '{target} có thể làm việc liên tiếp tối đa {count} ngày',
                    },
                    OFF_AFTER_CONSECUTIVE_WORK: {
                        label: 'Điều kiện làm việc-nghỉ',
                        sentence: '{target} cần ngày nghỉ sau {count} ngày làm việc liên tiếp',
                    },
                    MIN_OFF_AFTER_N: {
                        label: 'Điều kiện làm việc-nghỉ',
                        sentence: '{target} cần ít nhất {count} ngày nghỉ sau ca N',
                    },
                    NURSE_FORBID_WEEKEND: {
                        label: 'Điều kiện cá nhân',
                        sentence: '{nurse} không được làm việc cuối tuần hoặc ngày lễ',
                    },
                    NURSE_PREFER_SHIFT: {
                        label: 'Điều kiện cá nhân',
                        sentence: '{nurse} ưu tiên ca {shift}',
                    },
                    NURSE_AVOID_SHIFT: {
                        label: 'Điều kiện cá nhân',
                        sentence: '{nurse} muốn tránh ca {shift}',
                    },
                    MIN_OFF_AFTER_CONSECUTIVE_WORK: {
                        label: 'Điều kiện chuỗi làm việc và nghỉ',
                        sentence: '{target} nghỉ ít nhất {offCount} ngày sau khi làm liên tiếp từ {workCount} ngày',
                    },
                    AVOID_ISOLATED_WORK_DAY: {
                        label: 'Điều kiện chuỗi làm việc và nghỉ',
                        sentence: '{target} tránh chỉ làm một ngày giữa hai ngày nghỉ',
                    },
                    AVOID_ISOLATED_OFF_DAY: {
                        label: 'Điều kiện chuỗi làm việc và nghỉ',
                        sentence: '{target} tránh chỉ nghỉ một ngày giữa các ngày làm việc',
                    },
                    NURSE_MAX_WEEKEND_HOLIDAY_SHIFTS: {
                        label: 'Giới hạn theo người',
                        sentence: '{target} làm tối đa {count} ca {shift} cuối tuần hoặc ngày lễ mỗi {period}',
                    },
                    PRECEPTEE_NOT_ALONE_SHIFT: {
                        label: 'Kỹ năng và vai trò',
                        sentence: 'Xếp thêm một điều dưỡng cùng ca khi {preceptee} làm việc',
                    },
                    PRECEPTOR_PRECEPTEE_SAME_SHIFT: {
                        label: 'Kỹ năng và vai trò',
                        sentence: 'Xếp {preceptor} và {preceptee} cùng ca',
                    },
                    IMPORTANT_MAX_WORK_STREAK: {
                        label: 'Điều kiện cơ bản quan trọng',
                        sentence: 'Làm việc liên tiếp tối đa {days} ngày',
                    },
                    IMPORTANT_MAX_SAME_DUTY_STREAK: {
                        label: 'Điều kiện cơ bản quan trọng',
                        sentence: 'Cùng một ca được làm liên tiếp tối đa {days} ngày',
                    },
                    IMPORTANT_MIN_NIGHT_INTERVAL: {
                        label: 'Điều kiện cơ bản quan trọng',
                        sentence: 'Giữa các ca N cần cách nhau ít nhất {days} ngày',
                    },
                    IMPORTANT_MAX_NIGHT_STREAK: {
                        label: 'Điều kiện cơ bản quan trọng',
                        sentence: 'Ca N liên tiếp tối đa {days} ngày',
                    },
                    IMPORTANT_OFF_AFTER_NIGHT: {
                        label: 'Điều kiện cơ bản quan trọng',
                        sentence: 'Sau ca N cần ít nhất {days} ngày OFF',
                    },
                    IMPORTANT_NO_NIGHT_BEFORE_REQUEST_OFF: {
                        label: 'Điều kiện cơ bản quan trọng',
                        sentence: 'Không được xếp ca N vào ngày trước OFF đã đăng ký',
                    },
                    IMPORTANT_FORBIDDEN_DUTY_PATTERNS: {
                        label: 'Điều kiện cơ bản quan trọng',
                        sentence: 'Tránh các mẫu ND / NE / ED / EN / NOD',
                    },
                    SOFT_MIN_STAFF_BY_DUTY: {
                        label: 'Điều kiện nhân sự',
                        sentence: 'Ca {duty} cần ít nhất {count} người',
                    },
                    SOFT_MAX_STAFF_BY_DUTY: {
                        label: 'Điều kiện nhân sự',
                        sentence: 'Ca {duty} được xếp tối đa {count} người',
                    },
                    SOFT_MIN_STAFF_BY_DATE_DUTY: {
                        label: 'Điều kiện nhân sự',
                        sentence: '{date}, ca {duty} cần ít nhất {count} người',
                    },
                    SOFT_MIN_STAFF_WEEKEND_HOLIDAY: {
                        label: 'Điều kiện nhân sự',
                        sentence: 'Cuối tuần và ngày lễ, ca {duty} cần ít nhất {count} người',
                    },
                    SOFT_NO_N_TO_D: {
                        label: 'Điều kiện cấm mẫu',
                        sentence: '{target} nên tránh ca D vào ngày sau ca N',
                    },
                    SOFT_NO_N_TO_E: {
                        label: 'Điều kiện cấm mẫu',
                        sentence: '{target} nên tránh ca E vào ngày sau ca N',
                    },
                    SOFT_NO_E_TO_D: {
                        label: 'Điều kiện cấm mẫu',
                        sentence: '{target} nên tránh ca D vào ngày sau ca E',
                    },
                    SOFT_NO_E_TO_N: {
                        label: 'Điều kiện cấm mẫu',
                        sentence: '{target} nên tránh ca N vào ngày sau ca E',
                    },
                    SOFT_MAX_CONSECUTIVE_N: {
                        label: 'Điều kiện cấm mẫu',
                        sentence: '{target} chỉ được làm tối đa {count} ca N liên tiếp',
                    },
                    SOFT_MAX_CONSECUTIVE_WORK: {
                        label: 'Điều kiện làm việc-nghỉ',
                        sentence: '{target} được làm việc liên tiếp tối đa {days} ngày',
                    },
                    SOFT_NEED_OFF_AFTER_CONSECUTIVE: {
                        label: 'Điều kiện làm việc-nghỉ',
                        sentence: '{target} cần OFF sau {days} ngày làm việc liên tiếp',
                    },
                    SOFT_NEED_OFF_AFTER_N: {
                        label: 'Điều kiện làm việc-nghỉ',
                        sentence: '{target} cần ít nhất {days} ngày OFF sau ca N',
                    },
                    SOFT_NO_WEEKEND_FOR_NURSE: {
                        label: 'Điều kiện cá nhân',
                        sentence: '{nurse} không được làm việc cuối tuần hoặc ngày lễ',
                    },
                    SOFT_NO_SAME_DUTY_PAIR: {
                        label: 'Điều kiện kết hợp',
                        sentence: '{nurseA} và {nurseB} không được làm cùng ca',
                    },
                    SOFT_PREFER_SAME_DUTY_PAIR: {
                        label: 'Điều kiện kết hợp',
                        sentence: '{nurseA} nên làm cùng ca với {nurseB}',
                    },
                },
            },
        },
    },
    feature: {
        ...generatedVi.feature,
        account: {
            ...generatedVi.feature.account,
            edit: {
                ...generatedVi.feature.account.edit,
                birthDateFailed: 'Không thể lưu ngày sinh.',
            },
        },
    },
} as unknown as TLocale;
