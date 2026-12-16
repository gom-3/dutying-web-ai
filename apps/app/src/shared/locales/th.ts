import {th as generatedTh} from '../i18n/resources.generated';
import {constraintRuleHelpTh} from './constraint-rule-help';
import {type TLocale} from './ko';

export const th = {
    ...generatedTh,
    scheduleFinalValidation: {
        title: 'ตรวจสอบก่อนยืนยัน',
        summary: 'มีช่องว่าง {{emptyCount}} ช่อง และการละเมิดเงื่อนไขตารางเวร {{violationCount}} รายการ',
        description: 'ตรวจสอบรายละเอียด แล้วเลือกยืนยันตามนี้หรือกลับไปแก้ไข',
        edit: 'กลับไปแก้ไข',
        confirm: 'ยืนยันตามนี้',
        reviewStaffingException: 'ตรวจสอบข้อยกเว้นที่อนุมัติแล้ว',
        confirmStaffingException: 'ยืนยันด้วยข้อยกเว้นที่อนุมัติแล้ว',
        staffingExceptionApproved: 'ข้อยกเว้นที่อนุมัติสำหรับเดือนนี้',
        staffingExceptionDescription: 'คุณยืนยันตารางเวรนี้ด้วยข้อยกเว้นด้านอัตรากำลังที่อนุมัติแล้วได้ เกณฑ์อัตรากำลังของวอร์ดยังคงมีผล',
        staffingExceptionBlocked:
            'ไม่สามารถยืนยันตารางเวรนี้ด้วยข้อยกเว้นที่อนุมัติได้ โปรดตรวจสอบตารางที่อนุมัติ เงื่อนไขที่จำเป็น และช่องว่าง',
        failed: 'ตรวจสอบก่อนยืนยันไม่สำเร็จ กรุณาลองอีกครั้ง',
    },
    widget: {
        ...generatedTh.widget,
        wardChat: {
            ...generatedTh.widget.wardChat,
            enableAlertAria: 'เปิดการแจ้งเตือนข้อความใหม่ในแชตวอร์ด',
            disableAlertAria: 'ปิดการแจ้งเตือนข้อความใหม่ในแชตวอร์ด',
            alertOnTooltip: 'เปิดแจ้งเตือนข้อความใหม่',
            alertOffTooltip: 'ปิดแจ้งเตือนข้อความใหม่',
            previewOpenAria: 'เปิดข้อความใหม่จาก {{sender}}: {{text}}',
            unknownSender: 'แชตวอร์ด',
            emptyPreview: 'มีข้อความใหม่เข้ามา',
            photoPreview: 'ส่งรูปภาพแล้ว',
            addImageAria: 'เพิ่มรูปภาพ',
            addImageTitle: 'เพิ่มรูปภาพ',
            removeImageAria: 'ลบรูปภาพ {{name}}',
            removeImageTitle: 'ลบรูปภาพ',
            imageUploadingAria: 'กำลังอัปโหลดรูปภาพ',
            imagePreviewAria: 'ดูตัวอย่างรูปภาพ {{index}}/{{total}}',
            imagePreviewTitle: 'ดูตัวอย่างรูปภาพ',
            closeImagePreviewAria: 'ปิดตัวอย่างรูปภาพ',
            imageFallbackName: 'รูปภาพ',
            toast: {
                ...generatedTh.widget.wardChat.toast,
                imageUploadFailed: 'อัปโหลดรูปภาพไม่สำเร็จ โปรดลองอีกครั้ง',
                maxImageCount: 'ส่งรูปภาพได้สูงสุด {{count}} รูป',
                maxImageSize: 'รูปภาพต้องมีขนาดไม่เกิน {{size}}MB',
                imageOnly: 'อัปโหลดได้เฉพาะไฟล์รูปภาพเท่านั้น',
            },
        },
    },
    page: {
        ...generatedTh.page,
        login: {
            ...generatedTh.page.login,
            lineContinue: 'ต่อด้วย LINE',
            lineStart: 'เริ่มต้นด้วย LINE',
        },
        notifications: {
            openAria: 'เปิดการแจ้งเตือน',
            panelAria: 'รายการแจ้งเตือน',
            title: 'การแจ้งเตือน',
            unreadCount: 'การแจ้งเตือนที่ยังไม่ได้อ่าน {{count}} รายการ',
            unreadShort: 'ยังไม่อ่าน {{count}}',
            justNow: 'เมื่อสักครู่',
            minutesAgo: '{{count}} นาทีที่แล้ว',
            hoursAgo: '{{count}} ชั่วโมงที่แล้ว',
            loadFailed: 'ไม่สามารถโหลดการแจ้งเตือนได้',
            retry: 'ลองอีกครั้ง',
            empty: 'ไม่มีการแจ้งเตือนใหม่',
        },
        profile: {
            ...generatedTh.page.profile,
            birthDate: 'วันเกิด',
            validation: {
                ...generatedTh.page.profile.validation,
                birthDateInvalid: 'กรุณาใส่วันที่ตั้งแต่ 1900-01-01 ถึงวันนี้',
            },
        },
        member: {
            ...generatedTh.page.member,
            detail: {
                ...generatedTh.page.member.detail,
                shiftRatio: 'อัตราส่วนเวรรายเดือน',
                shiftRatioHelpAria: 'คำแนะนำอัตราส่วนเวรรายเดือน',
                shiftRatioHint: 'ปรับจำนวนวันเป้าหมายรายเดือนสำหรับเวร D/E/N/O ที่ทำได้',
                shiftRatioEmpty: 'เลือกเวร D/E/N/O ที่ทำได้เพื่อกำหนดอัตราส่วน',
                shiftRatioInputAria: 'จำนวนวันเวรรายเดือนของ {{shiftName}}',
                shiftRatioReset: 'ขยายอัตราส่วนเวรรายเดือน',
            },
        },
        makeShift: {
            ...generatedTh.page.makeShift,
            aiRefill: {
                ...generatedTh.page.makeShift.aiRefill,
                adjust: {
                    title: 'ลองพูดแบบนี้',
                    dialog: {
                        title: 'จะสร้างใหม่แบบไหนดี',
                        description:
                            'จะสร้างใหม่เลยก็ได้ หรือจะพิมพ์บอกทิศทางที่อยากเปลี่ยนก็ได้\nสิ่งที่บอกไว้จะอยู่ตลอดเดือนนี้และถูกใช้ในการสร้างครั้งถัดไปด้วย',
                        regenerate: 'สร้างใหม่',
                        close: 'ปิด',
                    },
                    examplesMore: 'ดูตัวอย่างเพิ่ม',
                    examplesLess: 'ย่อ',
                    inputHint: 'ถ้าเขียนเป็นเงื่อนไขได้ ก็พูดแบบนี้ได้ ใส่ชื่อ เวร (D/E/N/O) และตัวเลขจะแม่นยำขึ้น',
                    examples: {
                        clusterOn: 'จัดเวรให้ติดกันและให้วันหยุดติดกันสองวัน',
                        clusterOff: 'ลดเวรติดต่อกันและกระจายวันหยุดให้ถี่ขึ้น',
                        offBalance: 'ให้จำนวนวันหยุดของแต่ละคนเท่ากันมากขึ้น',
                        seniorityMix: 'อย่าให้เวรเดียวมีแต่พยาบาลใหม่ ให้ผสมความชำนาญ',
                        maxConsecutiveDay: 'เวรเช้าติดกันได้ไม่เกิน 4 วัน',
                        maxConsecutiveNight: 'เวรดึกติดกันได้ไม่เกิน 3 วัน',
                        maxConsecutiveWork: 'ทำงานติดกันได้ไม่เกิน 5 วัน แล้วให้หยุด',
                        offAfterNight: 'หลังเวรดึกให้หยุดสองวัน',
                        noIsolatedOff: 'อย่าให้หยุดวันเดียว ให้หยุดติดกันอย่างน้อยสองวัน',
                        forbidNightThenDay: 'วันถัดจากเวรดึกอย่าจัดเวรเช้า',
                        forbidEveningThenDay: 'เลี่ยงเวรเช้าในวันถัดจากเวรบ่าย',
                        monthlyNightCap: 'เวรดึกไม่เกิน 6 ครั้งต่อคนต่อเดือน',
                        weekendCap: 'เวรวันหยุดสุดสัปดาห์ไม่เกิน 3 ครั้งต่อคน',
                        nurseAvoidShift: 'เดือนนี้อย่าจัดเวรบ่ายให้ ○○',
                        nurseForbidWeekend: 'อย่าจัดเวรให้ ○○ ในวันเสาร์อาทิตย์',
                        pairNotSameShift: 'อย่าจัด ○○ กับ △△ อยู่เวรเดียวกัน',
                        pairSameShift: '○○ ต้องทำงานวันและเวรเดียวกับ △△',
                        nightKeeper: 'เดือนนี้ ○○ เป็นพยาบาลเวรดึก โดยขึ้นเวรดึกพอดี 12 ครั้ง',
                        pregnancyWeekdayDay: 'เดือนนี้พยาบาลตั้งครรภ์ ○○ ทำเฉพาะเวรเช้าในวันธรรมดา',
                        returnNoNight: 'เดือนนี้ ○○ ที่กลับมาทำงานทำเฉพาะเวรเช้าและบ่าย ไม่มีเวรดึก',
                        precepteeNotAlone: 'อย่าปล่อยพยาบาลใหม่ ○○ อยู่เวรดึกคนเดียว',
                        chargeCoverage: 'ทุกเวรดึกต้องมีพยาบาลหัวหน้าอย่างน้อย 1 คน',
                        combined: 'หลังเวรดึกให้หยุดสองวัน และเวรเช้าติดกันไม่เกิน 4 วัน',
                    },
                    severity: {
                        SOFT: 'แนะนำ',
                        HARD: 'บังคับ',
                        label: 'ความเข้มของ {{label}}',
                    },
                    conditionStatus: {WAITING_FOR_DATA: 'รอข้อมูลการดำเนินงาน', INACTIVE_CONDITION: 'ยังไม่ตรงตามเงื่อนไข'},
                    promote: {
                        title: 'ใช้กฎเหล่านี้เดือนหน้าด้วยไหม',
                        description:
                            'กฎที่คุณตั้งด้วยประโยคในเดือนนี้ เฉพาะที่เลือกเก็บไว้จะกลายเป็นเงื่อนไขของหอผู้ป่วย ที่เหลือจะจบในเดือนนี้',
                        keep: 'เก็บไว้',
                        discard: 'เฉพาะเดือนนี้',
                        confirm: 'ยืนยัน',
                        cancel: 'ยกเลิก',
                    },
                    monthRuleBadge: 'กฎของเดือนนี้',
                    remaining: '“{{label}}” ยังไม่ได้ {{count}} จุด',
                    remainingAction: 'ปรับให้แรงขึ้น',
                    downgraded: '“{{label}}” ตั้งเป็นบังคับไว้ แต่เดือนนี้ทำได้ไม่ครบ',
                    useSuggestion: 'ใช้ประโยคนี้',
                    applied: 'เปลี่ยน {{count}} ช่องแล้ว',
                    noChange: 'ไม่พบการเปลี่ยนแปลงที่นำไปใช้ได้ในการทำงานครั้งนี้',
                    failed: 'ปรับไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
                    notAllowed: 'ฟีเจอร์นี้ยังไม่เปิดให้บัญชีนี้ใช้งาน',
                    textInput: {
                        label: 'คำขอปรับตาราง',
                        placeholder: 'เช่น ให้วันหยุดสม่ำเสมอขึ้น และจัดเวรให้ติดกัน',
                        submit: 'ปรับ',
                        interpreting: 'กำลังอ่าน…',
                    },
                    interpretFailed: 'อ่านข้อความไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
                    lifetime: {
                        MONTH: 'เฉพาะเดือนนี้',
                        TEAM: 'ใช้ต่อไป',
                    },
                    card: {
                        title: 'เราเข้าใจแบบนี้',
                        empty: 'แปลงเป็นทิศทางการปรับไม่ได้ ลองพูดถึงวันหยุด การจัดเวรให้ติดกัน หรือระดับประสบการณ์',
                        lifetimeLabel: 'ระยะเวลาของ {{label}}',
                        teamHint: 'น่าจะใช้ต่อไป',
                        assumedBadge: 'ค่าเริ่มต้น',
                        assumedTooltip: 'คุณไม่ได้ระบุตัวเลข เราจึงเลือกให้ หากไม่ตรงโปรดบอกอีกครั้ง',
                        cellApplied: 'ตั้งค่าและตรึง {{count}} ช่องในตารางแล้ว',
                        cellNotApplied: 'ไม่พบช่องนั้นในตาราง',
                        ruleNote: 'ตั้งเป็นกฎได้ — ไม่ถูกใช้ในการปรับครั้งนี้',
                        apply: 'นำไปใช้',
                        cancel: 'ยกเลิก',
                    },
                    requests: {
                        title: 'คำขอเดือนนี้ {{count}} รายการ',
                        empty: 'ยังไม่มีคำขอ',
                        persistNote: 'สร้างใหม่แล้วคำขอเหล่านี้ยังอยู่ และถูกใช้ทุกครั้งที่เติมอัตโนมัติและปรับ',
                        remove: 'ปิด {{label}}',
                        carriedOver: 'จากเดือนก่อน',
                    },
                    carryOver: {
                        title: 'เดือนก่อนมีคำขอเหล่านี้',
                        description: 'เลือกคำขอที่จะใช้ต่อในเดือนนี้',
                        yes: 'เดือนนี้ด้วย',
                        no: 'ไม่',
                        apply: 'นำไปใช้',
                        skip: 'ข้าม',
                        applied: 'นำ {{count}} รายการมาใช้ในเดือนนี้แล้ว',
                        failed: 'นำมาใช้ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
                    },
                },
            },
            calendar: {
                ...generatedTh.page.makeShift.calendar,
                fixCell: 'ตรึง',
                unfixCell: 'ยกเลิกการตรึง',
                fixCellSuccess: 'ตรึงเวรแล้ว',
                unfixCellSuccess: 'ยกเลิกการตรึงเวรแล้ว',
                fixedStatusPin: 'เวรคงที่',
                requestStatusPin: 'เวรที่ขอ',
            },
            context: {
                switchToast: 'ย้ายไป {{month}}/{{year}} · {{teamName}} แล้ว',
            },
            constraints: {
                ...generatedTh.page.makeShift.constraints,
                help: constraintRuleHelpTh,
                toast: {
                    ...generatedTh.page.makeShift.constraints.toast,
                    changedElsewhere: 'เงื่อนไขถูกเปลี่ยนโดยคำขออื่น โปรดโหลดเงื่อนไขล่าสุดก่อนแก้ไขอีกครั้ง.',
                    reloadLatest: 'โหลดเงื่อนไขล่าสุด',
                    duplicateSkipped: 'มีเงื่อนไขเดียวกันอยู่แล้ว',
                    staffCountConflict: 'กฎจำนวนคนของกลุ่ม วันที่ และเวรเดียวกันขัดแย้งกัน โปรดรวมกฎที่ซ้ำซ้อนให้เหลือข้อเดียว',
                },
                savedWarnings: {
                    title: 'บันทึกแล้ว โปรดตรวจสอบเงื่อนไขด้านล่าง',
                },
                staffCountText: {
                    min: 'สำหรับ {{target}} ใน {{dateScope}} ต้องมีพยาบาลอย่างน้อย {{count}} คนสำหรับเวร {{shift}}',
                    max: 'สำหรับ {{target}} ใน {{dateScope}} สามารถจัดพยาบาลได้สูงสุด {{count}} คนสำหรับเวร {{shift}}',
                    exact: 'สำหรับ {{target}} ใน {{dateScope}} ต้องจัดพยาบาลเวร {{shift}} ให้ครบ {{count}} คนพอดี',
                },
                category: {
                    ...generatedTh.page.makeShift.constraints.category,
                    workRestStreaks: 'การทำงานต่อเนื่องและวันหยุด',
                    nightTransition: 'เวรกลางคืนและการเปลี่ยนกะ',
                    roleCoverage: 'ทักษะและบทบาท',
                },
                option: {
                    ...generatedTh.page.makeShift.constraints.option,
                    monthlyDayLabel: 'วันที่ {{day}} ของทุกเดือน',
                    everyday: 'ทุกวัน',
                    weekday: 'วันธรรมดา',
                    weekend: 'วันหยุดสุดสัปดาห์',
                    holiday: 'วันหยุดนักขัตฤกษ์',
                    weekendOrHoliday: 'วันหยุดสุดสัปดาห์/วันหยุด',
                    weekdayName: {
                        monday: 'วันจันทร์',
                        tuesday: 'วันอังคาร',
                        wednesday: 'วันพุธ',
                        thursday: 'วันพฤหัสบดี',
                        friday: 'วันศุกร์',
                        saturday: 'วันเสาร์',
                        sunday: 'วันอาทิตย์',
                    },
                    target: {
                        rotating: 'พยาบาลระบบ 3 กะทั่วไป',
                        nightDedicated: 'พยาบาลเวรกลางคืนประจำ',
                    },
                    staffCountOperator: {
                        min: 'อย่างน้อย',
                        max: 'สูงสุด',
                        exact: 'พอดี',
                    },
                },
                templates: {
                    CORE_MAX_CONTINUOUS_WORK: {
                        label: 'เงื่อนไขพื้นฐานสำคัญ',
                        sentence: '{target}ทำงานติดต่อกันได้สูงสุด{count}วัน',
                    },
                    CORE_MIN_NIGHT_INTERVAL: {
                        label: 'เงื่อนไขพื้นฐานสำคัญ',
                        sentence: '{target}ต้องมีระยะห่างอย่างน้อย{count}วันระหว่างเวร N',
                    },
                    CORE_MAX_CONTINUOUS_NIGHT: {
                        label: 'เงื่อนไขพื้นฐานสำคัญ',
                        sentence: '{target}ทำเวร N ติดต่อกันได้สูงสุด{count}ครั้ง',
                    },
                    CORE_MIN_CONTINUOUS_NIGHT: {
                        label: 'เงื่อนไขเวรกลางคืนและการเปลี่ยนกะ',
                        sentence: '{target}ทำเวร N ติดต่อกันอย่างน้อย{count}วัน',
                    },
                    CORE_MIN_OFF_AFTER_NIGHT: {
                        label: 'เงื่อนไขพื้นฐานสำคัญ',
                        sentence: '{target}ต้องมีวันหยุดอย่างน้อย{count}วันหลังเวร N',
                    },
                    CORE_EXCLUDE_NIGHT_BEFORE_REQ_OFF: {
                        label: 'เงื่อนไขพื้นฐานสำคัญ',
                        sentence: '{target}ห้ามทำเวร N ในวันก่อนวันหยุดที่ขอไว้',
                    },
                    STAFF_COUNT_BY_SHIFT: {
                        label: 'เงื่อนไขจำนวนคน',
                        sentence: 'สำหรับ {target} ใน {dateScope} เวร{shift}ต้องมี{operator}{count}คน',
                    },
                    MIN_STAFF_BY_SHIFT: {
                        label: 'เงื่อนไขจำนวนคน',
                        sentence: 'เวร{shift}ต้องมีอย่างน้อย{count}คน',
                    },
                    MAX_STAFF_BY_SHIFT: {
                        label: 'เงื่อนไขจำนวนคน',
                        sentence: 'เวร{shift}จัดได้สูงสุด{count}คน',
                    },
                    MIN_STAFF_BY_DATE_SHIFT: {
                        label: 'เงื่อนไขจำนวนคน',
                        sentence: 'วันที่ {date} ของทุกเดือน เวร{shift}ต้องมีอย่างน้อย{count}คน',
                    },
                    MIN_STAFF_WEEKEND_HOLIDAY_SHIFT: {
                        label: 'เงื่อนไขจำนวนคน',
                        sentence: 'วันหยุดสุดสัปดาห์และวันหยุด เวร{shift}ต้องมีอย่างน้อย{count}คน',
                    },
                    MAX_CONSECUTIVE_WORK_DAYS: {
                        label: 'เงื่อนไขงานและพัก',
                        sentence: '{target}ทำงานติดต่อกันได้สูงสุด{count}วัน',
                    },
                    OFF_AFTER_CONSECUTIVE_WORK: {
                        label: 'เงื่อนไขงานและพัก',
                        sentence: '{target}ต้องมีวันหยุดหลังทำงานติดต่อกัน{count}วัน',
                    },
                    MIN_OFF_AFTER_N: {
                        label: 'เงื่อนไขงานและพัก',
                        sentence: '{target}ต้องมีวันหยุดอย่างน้อย{count}วันหลังเวร N',
                    },
                    NURSE_FORBID_WEEKEND: {
                        label: 'เงื่อนไขรายบุคคล',
                        sentence: '{nurse}ห้ามทำงานวันหยุดสุดสัปดาห์หรือวันหยุด',
                    },
                    NURSE_PREFER_SHIFT: {
                        label: 'เงื่อนไขรายบุคคล',
                        sentence: '{nurse}ชอบเวร{shift}',
                    },
                    NURSE_AVOID_SHIFT: {
                        label: 'เงื่อนไขรายบุคคล',
                        sentence: '{nurse}ต้องการหลีกเลี่ยงเวร{shift}',
                    },
                    MIN_OFF_AFTER_CONSECUTIVE_WORK: {
                        label: 'เงื่อนไขการทำงานต่อเนื่องและวันหยุด',
                        sentence: '{target}พักอย่างน้อย{offCount}วันหลังทำงานติดต่อกันตั้งแต่{workCount}วัน',
                    },
                    AVOID_ISOLATED_WORK_DAY: {
                        label: 'เงื่อนไขการทำงานต่อเนื่องและวันหยุด',
                        sentence: '{target}หลีกเลี่ยงการทำงานเพียงวันเดียวระหว่างวันหยุด',
                    },
                    AVOID_ISOLATED_OFF_DAY: {
                        label: 'เงื่อนไขการทำงานต่อเนื่องและวันหยุด',
                        sentence: '{target}หลีกเลี่ยงการหยุดเพียงวันเดียวระหว่างวันทำงาน',
                    },
                    NURSE_MAX_WEEKEND_HOLIDAY_SHIFTS: {
                        label: 'ข้อจำกัดรายบุคคล',
                        sentence: '{target}ทำเวร{shift}ในวันหยุดสุดสัปดาห์หรือวันหยุดได้สูงสุด{count}ครั้งต่อ{period}',
                    },
                    PRECEPTEE_NOT_ALONE_SHIFT: {
                        label: 'ทักษะและบทบาท',
                        sentence: 'จัดพยาบาลอีกคนในเวรเดียวกันเมื่อ{preceptee}ทำงาน',
                    },
                    PRECEPTOR_PRECEPTEE_SAME_SHIFT: {
                        label: 'ทักษะและบทบาท',
                        sentence: 'จัด{preceptor}และ{preceptee}ให้อยู่เวรเดียวกัน',
                    },
                    IMPORTANT_MAX_WORK_STREAK: {
                        label: 'เงื่อนไขพื้นฐานสำคัญ',
                        sentence: 'ทำงานติดต่อกันได้สูงสุด{days}วัน',
                    },
                    IMPORTANT_MAX_SAME_DUTY_STREAK: {
                        label: 'เงื่อนไขพื้นฐานสำคัญ',
                        sentence: 'ทำเวรเดิมติดต่อกันได้สูงสุด{days}วัน',
                    },
                    IMPORTANT_MIN_NIGHT_INTERVAL: {
                        label: 'เงื่อนไขพื้นฐานสำคัญ',
                        sentence: 'เวร N ต้องเว้นอย่างน้อย{days}วัน',
                    },
                    IMPORTANT_MAX_NIGHT_STREAK: {
                        label: 'เงื่อนไขพื้นฐานสำคัญ',
                        sentence: 'เวร N ติดต่อกันได้สูงสุด{days}วัน',
                    },
                    IMPORTANT_OFF_AFTER_NIGHT: {
                        label: 'เงื่อนไขพื้นฐานสำคัญ',
                        sentence: 'หลังเวร N ต้องมี OFF อย่างน้อย{days}วัน',
                    },
                    IMPORTANT_NO_NIGHT_BEFORE_REQUEST_OFF: {
                        label: 'เงื่อนไขพื้นฐานสำคัญ',
                        sentence: 'ห้ามจัดเวร N ในวันก่อน OFF ที่ขอไว้',
                    },
                    IMPORTANT_FORBIDDEN_DUTY_PATTERNS: {
                        label: 'เงื่อนไขพื้นฐานสำคัญ',
                        sentence: 'หลีกเลี่ยงรูปแบบ ND / NE / ED / EN / NOD',
                    },
                    SOFT_MIN_STAFF_BY_DUTY: {
                        label: 'เงื่อนไขจำนวนคน',
                        sentence: 'เวร{duty}ต้องมีอย่างน้อย{count}คน',
                    },
                    SOFT_MAX_STAFF_BY_DUTY: {
                        label: 'เงื่อนไขจำนวนคน',
                        sentence: 'เวร{duty}จัดได้สูงสุด{count}คน',
                    },
                    SOFT_MIN_STAFF_BY_DATE_DUTY: {
                        label: 'เงื่อนไขจำนวนคน',
                        sentence: '{date} เวร{duty}ต้องมีอย่างน้อย{count}คน',
                    },
                    SOFT_MIN_STAFF_WEEKEND_HOLIDAY: {
                        label: 'เงื่อนไขจำนวนคน',
                        sentence: 'วันหยุดสุดสัปดาห์และวันหยุด เวร{duty}ต้องมีอย่างน้อย{count}คน',
                    },
                    SOFT_NO_N_TO_D: {
                        label: 'เงื่อนไขห้ามรูปแบบ',
                        sentence: '{target}ควรหลีกเลี่ยงเวร D ในวันถัดจากเวร N',
                    },
                    SOFT_NO_N_TO_E: {
                        label: 'เงื่อนไขห้ามรูปแบบ',
                        sentence: '{target}ควรหลีกเลี่ยงเวร E ในวันถัดจากเวร N',
                    },
                    SOFT_NO_E_TO_D: {
                        label: 'เงื่อนไขห้ามรูปแบบ',
                        sentence: '{target}ควรหลีกเลี่ยงเวร D ในวันถัดจากเวร E',
                    },
                    SOFT_NO_E_TO_N: {
                        label: 'เงื่อนไขห้ามรูปแบบ',
                        sentence: '{target}ควรหลีกเลี่ยงเวร N ในวันถัดจากเวร E',
                    },
                    SOFT_MAX_CONSECUTIVE_N: {
                        label: 'เงื่อนไขห้ามรูปแบบ',
                        sentence: '{target}ทำเวร N ติดต่อกันได้สูงสุด{count}ครั้ง',
                    },
                    SOFT_MAX_CONSECUTIVE_WORK: {
                        label: 'เงื่อนไขงานและพัก',
                        sentence: '{target}ทำงานติดต่อกันได้สูงสุด{days}วัน',
                    },
                    SOFT_NEED_OFF_AFTER_CONSECUTIVE: {
                        label: 'เงื่อนไขงานและพัก',
                        sentence: '{target}ต้องมี OFF หลังทำงานติดต่อกัน{days}วัน',
                    },
                    SOFT_NEED_OFF_AFTER_N: {
                        label: 'เงื่อนไขงานและพัก',
                        sentence: '{target}ต้องมี OFF อย่างน้อย{days}วันหลังเวร N',
                    },
                    SOFT_NO_WEEKEND_FOR_NURSE: {
                        label: 'เงื่อนไขรายบุคคล',
                        sentence: '{nurse}ห้ามทำงานวันหยุดสุดสัปดาห์หรือวันหยุด',
                    },
                    SOFT_NO_SAME_DUTY_PAIR: {
                        label: 'เงื่อนไขคู่',
                        sentence: '{nurseA}และ{nurseB}ห้ามทำเวรเดียวกัน',
                    },
                    SOFT_PREFER_SAME_DUTY_PAIR: {
                        label: 'เงื่อนไขคู่',
                        sentence: '{nurseA}ควรทำเวรเดียวกับ{nurseB}',
                    },
                },
            },
        },
    },
    feature: {
        ...generatedTh.feature,
        account: {
            ...generatedTh.feature.account,
            edit: {
                ...generatedTh.feature.account.edit,
                birthDateFailed: 'ไม่สามารถบันทึกวันเกิดได้',
            },
        },
    },
} as unknown as TLocale;
