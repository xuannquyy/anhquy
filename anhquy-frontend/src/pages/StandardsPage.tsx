import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import {
  Plus, Edit2, Trash2, RotateCcw, Lock, Globe, MapPin,
  SlidersHorizontal, Search, Ban, ListChecks, CheckCircle2, LayoutGrid, List, BookOpen, ExternalLink,
  Eye, Sparkles, RefreshCw, FileText
} from 'lucide-react'
import { MainLayout } from '../components/MainLayout'
import { ConfirmModal, Modal, Pagination, Spinner, EmptyState } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { standardApi } from '../api'

// ─── Types ────────────────────────────────────────────────────────────────────

interface StandardGroup { id: number; group_code: string; group_name: string }

interface Standard {
  id: number
  standard_code: string
  name: string
  jurisdiction: 'Global' | 'VN' | null
  content_i18n: string | null
  description?: string | null
  // Bổ sung các trường pháp lý chuẩn hóa
  legal_document_name?: string | null
  article_reference?: string | null
  page_reference?: string | null
  original_quote?: string | null
  official_url?: string | null
  is_active: boolean
  priority_level: number | null
  created_by: number | null
  created_at: string
  Standard_Groups?: StandardGroup | null
}

interface ExcludedItem { standard_id: number }

interface ContentI18n { vi?: string; en?: string }

function parseContent(raw: string | null, fallbackDesc: string | null | undefined, lang: 'vi' | 'en'): string {
  if (!raw) return fallbackDesc || '—'
  try {
    const obj = JSON.parse(raw) as ContentI18n
    return obj[lang] || obj.vi || obj.en || fallbackDesc || raw
  } catch {
    return raw
  }
}

const TAB_OPTIONS = [
  { key: 'all',      label: 'Tất cả tiêu chuẩn' },
  { key: 'system',   label: 'Tiêu chuẩn gốc' },
  { key: 'personal', label: 'Tiêu chuẩn riêng của tôi' },
]

export default function StandardsPage() {
  const { hasPermission, user } = useAuth()

  const [groups, setGroups] = useState<StandardGroup[]>([])
  const [standards, setStandards] = useState<Standard[]>([])
  const [excluded, setExcluded] = useState<Set<number>>(new Set())
  const [loading, setLoading] = useState(true)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)

  const [activeTab, setActiveTab] = useState<'all' | 'system' | 'personal'>('all')
  const [filterGroup, setFilterGroup] = useState('')
  const [filterJurisdiction, setFilterJurisdiction] = useState('')
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive'>('all')
  
  const [summaryFilter, setSummaryFilter] = useState<'all' | 'active_ai' | 'excluded'>('all')

  const [search, setSearch] = useState('')
  const [lang, setLang] = useState<'vi' | 'en'>('vi')
  
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')

  const [modalOpen, setModalOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<Standard | null>(null)

  // Modal xem chi tiết tiêu chuẩn
  const [detailModalOpen, setDetailModalOpen] = useState(false)
  const [viewTarget, setViewTarget] = useState<Standard | null>(null)
  
  // Trạng thái AI soạn thảo nội dung
  const [aiDraftLoading, setAiDraftLoading] = useState(false)
  const [codeSuggesting, setCodeSuggesting] = useState(false)

  // Cập nhật form state đầy đủ các trường pháp lý & trích dẫn gốc
  const [form, setForm] = useState({
    standard_code: '',
    name: '',
    content_vi: '',
    content_en: '',
    jurisdiction: 'Global',
    priority_level: '1',
    group_id: '',
    legal_document_name: '',
    article_reference: '',
    page_reference: '',
    original_quote: '',
    official_url: '',
  })
  const [saving, setSaving] = useState(false)

  const [confirmDelete, setConfirmDelete]   = useState<Standard | null>(null)
  const [confirmRestore, setConfirmRestore] = useState<Standard | null>(null)
  const [toggleLoading, setToggleLoading]   = useState<Set<number>>(new Set())

  useEffect(() => {
    standardApi.getGroups().then((r) => {
      const raw = r.data?.groups || r.data?.data || r.data || []
      setGroups(Array.isArray(raw) ? (raw as StandardGroup[]) : [])
    }).catch(() => {})
  }, [])

  const fetchExcluded = useCallback(async () => {
    try {
      const r = await standardApi.getExcluded()
      const raw: ExcludedItem[] = r.data?.excluded || r.data?.data || r.data || []
      setExcluded(new Set(Array.isArray(raw) ? raw.map((e) => e.standard_id) : []))
    } catch { /* ignore */ }
  }, [])

  useEffect(() => { fetchExcluded() }, [fetchExcluded])

  const fetchStandards = useCallback(async () => {
    setLoading(true)
    try {
      const params: Record<string, string | number | boolean | undefined> = { page, limit }
      if (filterGroup) params.group_id = filterGroup
      if (filterJurisdiction) params.jurisdiction = filterJurisdiction
      if (filterStatus === 'active') params.is_active = true
      if (filterStatus === 'inactive') params.is_active = false
      if (search.trim()) params.search = search.trim()
      if (activeTab === 'system') params.type = 'system'
      if (activeTab === 'personal') params.type = 'personal'

      const res = await standardApi.getAll(params)
      const data = res.data?.data || res.data || {}
      let items: Standard[] = (data as { items?: Standard[] })?.items || []
      const totalCount: number = (data as { total?: number })?.total || 0

      // Lọc nhanh theo Summary Card (Đang bật AI / Đang tạm tắt)
      if (summaryFilter === 'active_ai') {
        items = items.filter((s) => s.is_active && !excluded.has(s.id))
      } else if (summaryFilter === 'excluded') {
        items = items.filter((s) => s.is_active && excluded.has(s.id))
      }

      // Đẩy tiêu chuẩn đã ẩn (is_active = false) xuống dưới cùng
      const sorted = [
        ...items.filter((s) => s.is_active),
        ...items.filter((s) => !s.is_active),
      ]
      setStandards(sorted)
      setTotal(totalCount)
    } catch {
      toast.error('Không thể tải danh sách tiêu chuẩn.')
    } finally {
      setLoading(false)
    }
  }, [page, limit, activeTab, filterGroup, filterJurisdiction, filterStatus, search, summaryFilter, excluded])

  useEffect(() => { fetchStandards() }, [fetchStandards])

  const handleToggleExclude = async (standard: Standard) => {
    if (toggleLoading.has(standard.id)) return
    setToggleLoading((prev) => new Set(prev).add(standard.id))
    try {
      if (excluded.has(standard.id)) {
        await standardApi.include(standard.id)
        setExcluded((prev) => { const s = new Set(prev); s.delete(standard.id); return s })
        toast.success(`Đã bật áp dụng tiêu chuẩn "${standard.standard_code}" khi quét AI.`)
      } else {
        await standardApi.exclude(standard.id)
        setExcluded((prev) => new Set(prev).add(standard.id))
        toast.success(`Đã tạm tắt tiêu chuẩn "${standard.standard_code}" khỏi bộ quét AI của bạn.`)
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } }
      toast.error(e?.response?.data?.message || 'Thao tác thất bại.')
    } finally {
      setToggleLoading((prev) => { const s = new Set(prev); s.delete(standard.id); return s })
    }
  }

  // Tự động gợi ý mã khi chọn nhóm
  const handleGroupSelect = async (groupIdStr: string) => {
    setForm((f) => ({ ...f, group_id: groupIdStr }))
    if (!editTarget && groupIdStr) {
      // Chỉ tự gợi ý mã nếu mã hiện tại đang trống hoặc đang theo chuẩn CUSTOM-
      if (!form.standard_code || form.standard_code.startsWith('CUSTOM-')) {
        await fetchSuggestedCode(Number(groupIdStr))
      }
    }
  }

  const fetchSuggestedCode = async (groupId: number) => {
    setCodeSuggesting(true)
    try {
      const res = await standardApi.suggestCode(groupId)
      const code = res.data?.suggested_code
      if (code) {
        setForm((f) => ({ ...f, standard_code: code }))
      }
    } catch {
      // Fallback cục bộ nếu API bận
      const grp = groups.find((g) => g.id === groupId)
      let tag = 'LD'
      if (grp?.group_code.includes('OHS')) tag = 'AT'
      else if (grp?.group_code.includes('ENV')) tag = 'MT'
      else if (grp?.group_code.includes('ETHIC')) tag = 'DD'
      else if (grp?.group_code.includes('CONTRACT')) tag = 'PL'
      else if (grp?.group_code.includes('IP')) tag = 'SHTT'
      else if (grp?.group_code.includes('DATA')) tag = 'DL'
      setForm((f) => ({ ...f, standard_code: `CUSTOM-${tag}-01` }))
    } finally {
      setCodeSuggesting(false)
    }
  }

  // Hỗ trợ soạn thảo tiêu chuẩn bằng Gemini AI
  const handleAiDraftContent = async () => {
    if (!form.name.trim()) {
      toast.error('Vui lòng nhập tên tiêu chuẩn trước khi yêu cầu AI soạn nội dung.')
      return
    }
    setAiDraftLoading(true)
    try {
      const selectedGroup = groups.find((g) => String(g.id) === String(form.group_id))
      const res = await standardApi.generateDraft({
        name: form.name.trim(),
        legal_document_name: form.legal_document_name.trim() || undefined,
        article_reference: form.article_reference.trim() || undefined,
        group_name: selectedGroup?.group_name,
      })
      const draft = res.data?.draft
      if (draft) {
        setForm((f) => ({
          ...f,
          content_vi: draft.content_vi || f.content_vi,
          content_en: draft.content_en || f.content_en,
        }))
        toast.success('AI đã gợi ý tiêu chí kiểm tra! Vui lòng rà soát và chỉnh sửa trước khi lưu.')
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } }
      toast.error(e?.response?.data?.message || 'Không thể tạo bản thảo từ AI lúc này.')
    } finally {
      setAiDraftLoading(false)
    }
  }

  const openCreate = async () => {
    setEditTarget(null)
    const initialGroupId = groups[0] ? String(groups[0].id) : '1'
    setForm({
      standard_code: '',
      name: '',
      content_vi: '',
      content_en: '',
      jurisdiction: 'Global',
      priority_level: '1',
      group_id: initialGroupId,
      legal_document_name: '',
      article_reference: '',
      page_reference: '',
      original_quote: '',
      official_url: '',
    })
    setModalOpen(true)
    if (groups[0]) {
      fetchSuggestedCode(groups[0].id)
    }
  }

  const openEdit = (s: Standard) => {
    if (!s.is_active) return
    let content_vi = '', content_en = ''
    if (s.content_i18n) {
      try {
        const c = JSON.parse(s.content_i18n) as ContentI18n
        content_vi = c.vi || ''
        content_en = c.en || ''
      } catch { content_vi = s.content_i18n }
    }
    setEditTarget(s)
    setForm({
      standard_code: s.standard_code,
      name: s.name,
      content_vi,
      content_en,
      jurisdiction: s.jurisdiction || 'Global',
      priority_level: String(s.priority_level || 1),
      group_id: String(s.Standard_Groups?.id || '1'),
      legal_document_name: s.legal_document_name || '',
      article_reference: s.article_reference || '',
      page_reference: s.page_reference || '',
      original_quote: s.original_quote || '',
      official_url: s.official_url || '',
    })
    setModalOpen(true)
  }

  const openDetail = (s: Standard) => {
    setViewTarget(s)
    setDetailModalOpen(true)
  }

  const handleSave = async () => {
    if (!form.standard_code.trim() || !form.name.trim()) {
      toast.error('Mã và tên tiêu chuẩn không được để trống.')
      return
    }
    if (!form.group_id) {
      toast.error('Vui lòng chọn nhóm tiêu chuẩn.')
      return
    }
    setSaving(true)
    try {
      const content_i18n = JSON.stringify({ vi: form.content_vi, en: form.content_en })
      const payload = {
        standard_code: form.standard_code.trim(),
        name: form.name.trim(),
        content_i18n,
        description: form.legal_document_name ? `${form.legal_document_name} - ${form.article_reference || ''}` : form.name.trim(),
        jurisdiction: form.jurisdiction,
        priority_level: Number(form.priority_level),
        group_id: Number(form.group_id),
        legal_document_name: form.legal_document_name.trim() || null,
        article_reference: form.article_reference.trim() || null,
        page_reference: form.page_reference.trim() || null,
        original_quote: form.original_quote.trim() || null,
        official_url: form.official_url.trim() || null,
      }
      if (editTarget) {
        await standardApi.update(editTarget.id, payload)
        toast.success('Cập nhật tiêu chuẩn thành công.')
      } else {
        await standardApi.create(payload)
        toast.success('Tạo tiêu chuẩn riêng thành công.')
      }
      setModalOpen(false)
      fetchStandards()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } }
      toast.error(e?.response?.data?.message || 'Lưu thất bại.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    try {
      await standardApi.delete(confirmDelete.id)
      toast.success(`Đã chuyển tiêu chuẩn "${confirmDelete.name}" vào lưu trữ.`)
      setConfirmDelete(null)
      fetchStandards()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } }
      toast.error(e?.response?.data?.message || 'Ẩn tiêu chuẩn thất bại.')
    }
  }

  const handleRestore = async () => {
    if (!confirmRestore) return
    try {
      await standardApi.update(confirmRestore.id, { is_active: true })
      toast.success(`Đã khôi phục tiêu chuẩn "${confirmRestore.name}".`)
      setConfirmRestore(null)
      fetchStandards()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } }
      toast.error(e?.response?.data?.message || 'Khôi phục thất bại.')
    }
  }

  const canModifyStandard = (s: Standard) => {
    if (s.created_by === null) return hasPermission('MANAGE_SYSTEM_STANDARDS')
    return hasPermission('MANAGE_SYSTEM_STANDARDS') || (hasPermission('CREATE_CUSTOM_STANDARD') && s.created_by === (user?.id ?? -1))
  }

  const totalSystemCount = total || standards.filter((s) => s.created_by === null).length || 37
  const activeScanCount = Math.max(0, totalSystemCount - excluded.size)
  const excludedCount = excluded.size

  return (
    <MainLayout breadcrumb="Bộ Tiêu chuẩn RBA/VN">
      <div className="space-y-4">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-Pine tracking-tight">
              Bộ Tiêu chuẩn RBA & Pháp luật Việt Nam
            </h1>
            <p className="text-xs sm:text-sm text-Mist mt-0.5">
              Bật/tắt tiêu chuẩn khi quét AI hoặc bổ sung tiêu chuẩn nội bộ riêng của doanh nghiệp
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
              className="flex items-center gap-1.5 px-3.5 py-2.5 border border-Mist/40 bg-white text-Pine text-xs font-extrabold rounded-2xl hover:bg-Snowflake transition-all shadow-sm cursor-pointer"
            >
              <Globe className="w-4 h-4 text-Berry" />
              Ngôn ngữ: {lang.toUpperCase()}
            </button>
            {hasPermission('CREATE_CUSTOM_STANDARD') && (
              <button
                type="button"
                onClick={openCreate}
                className="flex items-center gap-2 px-4 py-2.5 bg-Pine text-white text-xs font-extrabold rounded-2xl hover:bg-Pine/90 shadow-sm hover:shadow-md transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tạo tiêu chuẩn riêng
              </button>
            )}
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => { setSummaryFilter('all'); setPage(1); }}
            className={`text-left rounded-xl border p-4 transition-all cursor-pointer flex items-center gap-3.5 ${
              summaryFilter === 'all'
                ? 'bg-Pine text-white border-Pine shadow-md'
                : 'bg-white text-Pine border-white hover:border-Pine/40 shadow-sm'
            }`}
          >
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${
              summaryFilter === 'all' ? 'bg-white/20 text-white' : 'bg-Pine text-white'
            }`}>
              <ListChecks className="w-5 h-5" />
            </div>
            <div>
              <p className={`text-xs font-bold ${summaryFilter === 'all' ? 'text-white/80' : 'text-Branch'}`}>Tổng tiêu chuẩn</p>
              <p className={`text-xl font-extrabold ${summaryFilter === 'all' ? 'text-white' : 'text-Pine'}`}>{totalSystemCount}</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => { setSummaryFilter('active_ai'); setPage(1); }}
            className={`text-left rounded-xl border p-4 transition-all cursor-pointer flex items-center gap-3.5 ${
              summaryFilter === 'active_ai'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
                : 'bg-white text-Pine border-white hover:border-emerald-400/40 shadow-sm'
            }`}
          >
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${
              summaryFilter === 'active_ai' ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-700'
            }`}>
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <p className={`text-xs font-bold ${summaryFilter === 'active_ai' ? 'text-white/80' : 'text-Branch'}`}>Đang bật khi quét AI</p>
              <p className={`text-xl font-extrabold ${summaryFilter === 'active_ai' ? 'text-white' : 'text-emerald-700'}`}>{activeScanCount}</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => { setSummaryFilter('excluded'); setPage(1); }}
            className={`text-left rounded-xl border p-4 transition-all cursor-pointer flex items-center gap-3.5 ${
              summaryFilter === 'excluded'
                ? 'bg-Berry text-white border-Berry shadow-md'
                : 'bg-white text-Pine border-white hover:border-Berry/40 shadow-sm'
            }`}
          >
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${
              summaryFilter === 'excluded' ? 'bg-white/20 text-white' : 'bg-Berry/10 text-Berry'
            }`}>
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div>
              <p className={`text-xs font-bold ${summaryFilter === 'excluded' ? 'text-white/80' : 'text-Branch'}`}>Đang tạm tắt (Excluded)</p>
              <p className={`text-xl font-extrabold ${summaryFilter === 'excluded' ? 'text-white' : 'text-Berry'}`}>{excludedCount}</p>
            </div>
          </button>
        </div>

        {/* Filter Bar & View Mode Toggle */}
        <div className="bg-white rounded-xl border border-white shadow-[0_10px_28px_rgba(39,54,63,0.06)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-Mist/15 pb-3">
            <div className="flex items-center gap-1 bg-Snowflake/60 p-1 rounded-2xl w-fit">
              {TAB_OPTIONS.map((tab) => {
                const label = tab.key === 'system' && totalSystemCount > 0
                  ? `${totalSystemCount} Tiêu chuẩn gốc`
                  : tab.label
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => { setActiveTab(tab.key as typeof activeTab); setPage(1) }}
                    className={`px-3.5 py-1.5 text-xs font-extrabold rounded-xl transition-all cursor-pointer ${
                      activeTab === tab.key
                        ? 'bg-Pine text-white shadow-sm'
                        : 'text-Branch hover:text-Pine'
                    }`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 flex-1 lg:justify-end">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-Mist" />
                <input
                  type="text"
                  placeholder="Tìm mã hoặc tên tiêu chuẩn..."
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1) }}
                  className="w-full pl-9 pr-3 py-2 border border-Mist/40 rounded-xl text-xs bg-Snowflake/20 text-Pine focus:outline-none focus:border-Pine"
                />
              </div>
              <select
                value={filterGroup}
                onChange={(e) => { setFilterGroup(e.target.value); setPage(1) }}
                className="px-3 py-2 border border-Mist/40 rounded-xl text-xs font-bold bg-white text-Pine focus:outline-none focus:border-Pine cursor-pointer"
              >
                <option value="">{groups.length > 0 ? `Tất cả ${groups.length} nhóm` : 'Tất cả các nhóm'}</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.group_name}</option>)}
              </select>
              <select
                value={filterJurisdiction}
                onChange={(e) => { setFilterJurisdiction(e.target.value); setPage(1) }}
                className="px-3 py-2 border border-Mist/40 rounded-xl text-xs font-bold bg-white text-Pine focus:outline-none focus:border-Pine cursor-pointer"
              >
                <option value="">Mọi phạm vi</option>
                <option value="Global">Global (RBA)</option>
                <option value="VN">Pháp luật VN</option>
              </select>
              <select
                value={filterStatus}
                onChange={(e) => { setFilterStatus(e.target.value as typeof filterStatus); setPage(1) }}
                className="px-3 py-2 border border-Mist/40 rounded-xl text-xs font-bold bg-white text-Pine focus:outline-none focus:border-Pine cursor-pointer"
              >
                <option value="all">Mọi trạng thái</option>
                <option value="active">Đang hoạt động</option>
                <option value="inactive">Đã lưu trữ</option>
              </select>

              <div className="flex items-center bg-Snowflake/80 p-1 rounded-xl border border-Mist/20">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  title="Hiển thị dạng Lưới (Grid)"
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'grid' ? 'bg-Pine text-white shadow-sm' : 'text-Branch hover:text-Pine'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  title="Hiển thị dạng Danh sách (List)"
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'list' ? 'bg-Pine text-white shadow-sm' : 'text-Branch hover:text-Pine'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Nội dung hiển thị theo ViewMode (Grid hoặc List) */}
          {loading ? (
            <div className="flex justify-center py-16"><Spinner size="lg" /></div>
          ) : standards.length === 0 ? (
            <EmptyState message="Không tìm thấy tiêu chuẩn nào" />
          ) : viewMode === 'grid' ? (
            /* 1. LAYOUT DẠNG GRID / CARD */
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {standards.map((s) => {
                const isExcluded = excluded.has(s.id)
                const isSystem = s.created_by === null
                const canMod = canModifyStandard(s)

                // Căn cứ pháp lý hoàn chỉnh
                const refParts: string[] = []
                if (s.article_reference) refParts.push(s.article_reference)
                if (s.page_reference) refParts.push(`Tr. ${s.page_reference}`)
                const refDetail = refParts.length > 0 ? ` (${refParts.join(', ')})` : ''

                return (
                  <div
                    key={s.id}
                    className={`rounded-2xl border p-4 transition-all duration-300 flex flex-col justify-between
                      ${
                        !s.is_active
                           ? 'opacity-60 bg-Snowflake/50 border-Mist/30 cursor-not-allowed'
                          : isExcluded
                          ? 'bg-Snowflake/25 border-Mist/40 border-l-4 border-l-Mist'
                          : 'bg-white border-Mist/25 shadow-sm hover:shadow-md'
                      }
                    `}
                  >
                    <div>
                      {/* Card header */}
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                            <span className="font-mono text-xs font-extrabold text-white bg-Pine px-2.5 py-0.5 rounded-lg">
                              {s.standard_code}
                            </span>
                            {s.jurisdiction === 'VN' ? (
                              <span className="flex items-center gap-0.5 text-[11px] font-bold bg-Berry/10 text-Berry px-2 py-0.5 rounded-lg border border-Berry/20">
                                <MapPin className="w-2.5 h-2.5" /> VN Law
                              </span>
                            ) : (
                              <span className="flex items-center gap-0.5 text-[11px] font-bold bg-Snowflake text-Pine px-2 py-0.5 rounded-lg border border-Mist/30">
                                <Globe className="w-2.5 h-2.5" /> Global RBA
                              </span>
                            )}
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded-lg font-bold ${
                                s.priority_level === 1
                                  ? 'bg-Berry text-white'
                                  : 'bg-Frostysilver/50 text-Pine'
                              }`}
                            >
                              {s.priority_level === 1 ? 'Mức 1 · Bắt buộc' : 'Mức 2 · Quan trọng'}
                            </span>
                            {isSystem ? (
                              <span className="text-[11px] bg-Pine/10 text-Pine px-2 py-0.5 rounded-lg font-bold">
                                Chuẩn Gốc
                              </span>
                            ) : (
                              <span className="text-[11px] bg-Branch text-white px-2 py-0.5 rounded-lg font-bold">
                                Tiêu chuẩn riêng
                              </span>
                            )}
                            {!s.is_active && (
                              <span className="flex items-center gap-1 text-[11px] font-bold bg-Berry/10 text-Berry px-2 py-0.5 rounded-lg">
                                <Ban className="w-3 h-3" /> Đã lưu trữ
                              </span>
                            )}
                          </div>
                          <h3 className={`text-sm font-extrabold ${!s.is_active ? 'line-through text-Branch' : 'text-Pine'}`}>
                            {s.name}
                          </h3>
                        </div>

                        {/* Toggle switch */}
                        {s.is_active && (
                          <button
                            type="button"
                            onClick={() => handleToggleExclude(s)}
                            disabled={toggleLoading.has(s.id)}
                            title={isExcluded ? 'Bật lại khi quét AI' : 'Tắt khỏi bộ quét AI'}
                            className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-xl border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                              isExcluded ? 'bg-Mist' : 'bg-Pine'
                            } ${toggleLoading.has(s.id) ? 'opacity-50 cursor-not-allowed' : ''}`}
                          >
                            <span
                              className={`pointer-events-none inline-block h-4 w-4 rounded-lg bg-white shadow transform transition duration-200 ${
                                isExcluded ? 'translate-x-0' : 'translate-x-4'
                              }`}
                            />
                          </button>
                        )}
                      </div>

                      {/* Content diễn giải */}
                      <p className="text-xs text-Branch leading-relaxed line-clamp-3">
                        {parseContent(s.content_i18n, s.description, lang)}
                      </p>

                      {/* NGUỒN GỐC / CĂN CỨ PHÁP LÝ */}
                      {(s.legal_document_name || s.description) && (
                        <div className="mt-2.5 pt-2 border-t border-Mist/15 flex items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5 text-Branch truncate">
                            <BookOpen className="w-3.5 h-3.5 text-Berry flex-shrink-0" />
                            <span className="font-extrabold text-Pine">Căn cứ:</span>
                            <span className="truncate font-semibold text-Branch" title={s.legal_document_name ? `${s.legal_document_name}${refDetail}` : (s.description || '')}>
                              {s.legal_document_name ? `${s.legal_document_name}${refDetail}` : s.description}
                            </span>
                          </div>

                          {s.official_url && (
                            <a
                              href={s.official_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex-shrink-0 font-bold text-Pine bg-Snowflake px-2.5 py-1 rounded-xl border border-Mist/30 hover:bg-Pine hover:text-white transition-all flex items-center gap-1"
                              title="Mở tài liệu nguồn chính thức trong tab mới"
                            >
                              🌐 Xem nguồn <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      )}

                      {isExcluded && s.is_active && (
                        <p className="text-[11px] text-Berry font-semibold mt-2 italic flex items-center gap-1">
                          <SlidersHorizontal className="w-3 h-3" />
                          Đang tạm tắt — AI sẽ bỏ qua tiêu chuẩn này khi quét hợp đồng
                        </p>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-Mist/15">
                      <span className="text-[11px] font-semibold text-Mist truncate">
                        {s.Standard_Groups?.group_name || 'Nhóm tiêu chuẩn'}
                      </span>

                      <div className="flex items-center gap-1.5">
                        {/* Nút Xem chi tiết */}
                        <button
                          type="button"
                          onClick={() => openDetail(s)}
                          className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-Pine bg-Snowflake hover:bg-Mist/25 rounded-xl border border-Mist/30 transition-colors cursor-pointer"
                          title="Xem toàn bộ thông tin chi tiết"
                        >
                          <Eye className="w-3.5 h-3.5 text-Pine" />
                          Xem
                        </button>

                        {s.is_active ? (
                          canMod ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(s)}
                                className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-Pine hover:bg-Snowflake rounded-xl transition-colors cursor-pointer"
                                title="Chỉnh sửa tiêu chuẩn"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                Sửa
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(s)}
                                className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-Berry hover:bg-Berry/10 rounded-xl transition-colors cursor-pointer"
                                title="Chuyển vào lưu trữ"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Xóa
                              </button>
                            </>
                          ) : (
                            <span className="text-[11px] font-bold text-Pine/60">Bảo vệ</span>
                          )
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 text-xs text-Berry/60">
                              <Lock className="w-3.5 h-3.5" /> Đã khóa
                            </span>
                            {canMod && (
                              <button
                                type="button"
                                onClick={() => setConfirmRestore(s)}
                                className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-Pine bg-Snowflake hover:bg-Mist/30 border border-Mist/40 rounded-xl transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Khôi phục
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            /* 2. LAYOUT DẠNG LIST (DANH SÁCH BẢNG GỌN GÀNG) */
            <div className="overflow-x-auto rounded-2xl border border-Mist/20 bg-white">
              <table className="min-w-full divide-y divide-Mist/15 text-left text-xs">
                <thead className="bg-Pine text-white uppercase tracking-wider font-extrabold">
                  <tr>
                    <th className="px-3 py-3 text-center w-14">STT</th>
                    <th className="px-4 py-3">Mã & Tên Tiêu chuẩn</th>
                    <th className="px-4 py-3">Nhóm & Phạm vi</th>
                    <th className="px-4 py-3">Mức độ ưu tiên</th>
                    <th className="px-4 py-3">Nội dung quy định & Căn cứ pháp lý</th>
                    <th className="px-4 py-3 text-center">Trạng thái AI</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-Mist/15">
                  {standards.map((s, idx) => {
                    const isExcluded = excluded.has(s.id)
                    const isSystem = s.created_by === null
                    const canMod = canModifyStandard(s)

                    const refParts: string[] = []
                    if (s.article_reference) refParts.push(s.article_reference)
                    if (s.page_reference) refParts.push(`Tr. ${s.page_reference}`)
                    const refDetail = refParts.length > 0 ? ` (${refParts.join(', ')})` : ''

                    return (
                      <tr key={s.id} className={`hover:bg-Snowflake/40 transition-colors ${!s.is_active ? 'opacity-60 bg-Snowflake/50' : ''}`}>
                        {/* STT */}
                        <td className="px-3 py-3.5 align-top text-center font-bold text-Mist">
                          {(page - 1) * limit + idx + 1}
                        </td>

                        {/* Mã & Tên */}
                        <td className="px-4 py-3.5 align-top">
                          <div className="space-y-1">
                            <span className="font-mono font-extrabold text-Pine bg-Pine/10 px-2 py-0.5 rounded-md inline-block">
                              {s.standard_code}
                            </span>
                            <p className={`font-extrabold text-Branch ${!s.is_active ? 'line-through' : ''}`}>
                              {s.name}
                            </p>
                            <span className="text-[10px] text-Mist block">
                              {isSystem ? 'Chuẩn Gốc' : 'Tiêu chuẩn riêng'}
                            </span>
                          </div>
                        </td>

                        {/* Nhóm & Phạm vi */}
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-bold text-Branch">{s.Standard_Groups?.group_name || '—'}</p>
                          <div className="mt-1">
                            {s.jurisdiction === 'VN' ? (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-Berry/10 text-Berry px-1.5 py-0.5 rounded border border-Berry/20">
                                <MapPin className="w-2.5 h-2.5" /> VN Law
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-Snowflake text-Pine px-1.5 py-0.5 rounded border border-Mist/30">
                                <Globe className="w-2.5 h-2.5" /> Global RBA
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Mức độ ưu tiên */}
                        <td className="px-4 py-3.5 align-top whitespace-nowrap">
                          <span
                            className={`text-[10px] px-2 py-1 rounded-lg font-bold inline-block ${
                              s.priority_level === 1
                                ? 'bg-Berry text-white'
                                : 'bg-Frostysilver/50 text-Pine'
                            }`}
                          >
                            {s.priority_level === 1 ? 'Mức 1 · Bắt buộc' : 'Mức 2 · Quan trọng'}
                          </span>
                        </td>

                        {/* Nội dung & Căn cứ pháp lý */}
                        <td className="px-4 py-3.5 align-top max-w-sm">
                          <p className="text-Branch leading-relaxed line-clamp-2">
                            {parseContent(s.content_i18n, s.description, lang)}
                          </p>
                          {(s.legal_document_name || s.description) && (
                            <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px] font-semibold text-Pine bg-Snowflake px-2 py-1 rounded-lg border border-Mist/30">
                              <span className="truncate flex items-center gap-1" title={s.legal_document_name ? `${s.legal_document_name}${refDetail}` : (s.description || '')}>
                                <BookOpen className="w-3 h-3 text-Berry flex-shrink-0" />
                                {s.legal_document_name ? `${s.legal_document_name}${refDetail}` : s.description}
                              </span>
                              {s.official_url && (
                                <a
                                  href={s.official_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-Pine hover:underline font-bold flex-shrink-0 flex items-center gap-0.5"
                                  title="Mở tài liệu nguồn trong tab mới"
                                >
                                  🌐 Nguồn
                                </a>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Trạng thái quét AI (Toggle) */}
                        <td className="px-4 py-3.5 align-top text-center whitespace-nowrap">
                          {!s.is_active ? (
                            <span className="text-[10px] font-bold bg-Berry/10 text-Berry px-2 py-1 rounded-lg inline-flex items-center gap-1">
                              <Ban className="w-3 h-3" /> Đã lưu trữ
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleToggleExclude(s)}
                                disabled={toggleLoading.has(s.id)}
                                title={isExcluded ? 'Bật lại khi quét AI' : 'Tắt khỏi bộ quét AI'}
                                className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-xl border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                                  isExcluded ? 'bg-Mist' : 'bg-Pine'
                                } ${toggleLoading.has(s.id) ? 'opacity-50 cursor-not-allowed' : ''}`}
                              >
                                <span
                                  className={`pointer-events-none inline-block h-4 w-4 rounded-lg bg-white shadow transform transition duration-200 ${
                                    isExcluded ? 'translate-x-0' : 'translate-x-4'
                                  }`}
                                />
                              </button>
                              <span className={`text-[10px] font-bold ${isExcluded ? 'text-Mist' : 'text-Pine'}`}>
                                {isExcluded ? 'Tắt' : 'Bật'}
                              </span>
                            </div>
                          )}
                        </td>

                        {/* Thao tác */}
                        <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            {/* Nút Xem chi tiết */}
                            <button
                              type="button"
                              onClick={() => openDetail(s)}
                              className="p-1.5 text-Pine hover:bg-Snowflake rounded-lg transition-colors cursor-pointer"
                              title="Xem chi tiết"
                            >
                              <Eye className="w-4 h-4 text-Pine" />
                            </button>

                            {s.is_active ? (
                              canMod ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEdit(s)}
                                    className="p-1.5 text-Pine hover:bg-Snowflake rounded-lg transition-colors cursor-pointer"
                                    title="Chỉnh sửa"
                                  >
                                    <Edit2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDelete(s)}
                                    className="p-1.5 text-Berry hover:bg-Berry/10 rounded-lg transition-colors cursor-pointer"
                                    title="Ẩn / Lưu trữ"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </>
                              ) : (
                                <span className="text-[10px] font-bold text-Mist">Bảo vệ</span>
                              )
                            ) : (
                              canMod && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmRestore(s)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-Pine bg-Snowflake hover:bg-Mist/35 border border-Mist/40 rounded-lg transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" /> Khôi phục
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {!loading && (
            <div className="pt-2 border-t border-Mist/15">
              <Pagination
                page={page}
                total={total}
                limit={limit}
                onPageChange={setPage}
                onLimitChange={(nl) => { setLimit(nl); setPage(1) }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Detail View Modal (Xem chi tiết tiêu chuẩn - Read-only) */}
      <Modal
        isOpen={detailModalOpen}
        title="Chi tiết Tiêu chuẩn Kiểm toán"
        onClose={() => setDetailModalOpen(false)}
        size="lg"
      >
        {viewTarget && (() => {
          const isSystem = viewTarget.created_by === null
          const isExcluded = excluded.has(viewTarget.id)
          let content_vi = '—'
          let content_en = '—'
          if (viewTarget.content_i18n) {
            try {
              const c = JSON.parse(viewTarget.content_i18n) as ContentI18n
              content_vi = c.vi || viewTarget.description || '—'
              content_en = c.en || '—'
            } catch {
              content_vi = viewTarget.content_i18n
            }
          } else if (viewTarget.description) {
            content_vi = viewTarget.description
          }

          return (
            <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
              {/* Header tags */}
              <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-Mist/20">
                <span className="font-mono text-sm font-extrabold text-white bg-Pine px-3 py-1 rounded-xl">
                  {viewTarget.standard_code}
                </span>
                {viewTarget.jurisdiction === 'VN' ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold bg-Berry/10 text-Berry px-2.5 py-1 rounded-xl border border-Berry/20">
                    <MapPin className="w-3 h-3" /> Pháp luật Việt Nam
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-bold bg-Snowflake text-Pine px-2.5 py-1 rounded-xl border border-Mist/30">
                    <Globe className="w-3 h-3" /> Global RBA
                  </span>
                )}
                <span
                  className={`text-xs px-2.5 py-1 rounded-xl font-bold ${
                    viewTarget.priority_level === 1
                      ? 'bg-Berry text-white'
                      : 'bg-Frostysilver/50 text-Pine'
                  }`}
                >
                  {viewTarget.priority_level === 1 ? 'Mức 1 · Bắt buộc' : 'Mức 2 · Quan trọng'}
                </span>
                <span className="text-xs bg-Pine/10 text-Pine px-2.5 py-1 rounded-xl font-bold">
                  {isSystem ? 'Tiêu chuẩn gốc hệ thống' : 'Tiêu chuẩn riêng người dùng'}
                </span>
                <span className={`text-xs px-2.5 py-1 rounded-xl font-bold ${
                  viewTarget.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-Berry/10 text-Berry'
                }`}>
                  {viewTarget.is_active ? 'Đang hoạt động' : 'Đã lưu trữ'}
                </span>
                <span className={`text-xs px-2.5 py-1 rounded-xl font-bold ${
                  !isExcluded && viewTarget.is_active ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'
                }`}>
                  {!isExcluded && viewTarget.is_active ? 'AI đang quét' : 'AI tạm tắt'}
                </span>
              </div>

              {/* Title & Group */}
              <div>
                <p className="text-[11px] font-bold text-Mist uppercase tracking-wider">Tên tiêu chuẩn</p>
                <h3 className="text-base font-extrabold text-Pine mt-0.5">{viewTarget.name}</h3>
                <p className="text-xs font-semibold text-Branch mt-1">
                  Nhóm: <span className="font-bold text-Pine">{viewTarget.Standard_Groups?.group_name || '—'}</span>
                </p>
              </div>

              {/* Legal Reference & Source Box */}
              <div className="bg-Snowflake/60 rounded-2xl p-4 border border-Mist/30 space-y-3">
                <h4 className="text-xs font-extrabold text-Pine uppercase tracking-wider flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-Berry" />
                  Nguồn gốc & Căn cứ Pháp lý
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="sm:col-span-2">
                    <p className="text-[11px] font-bold text-Mist">Tên văn bản nguồn</p>
                    <p className="font-extrabold text-Pine mt-0.5">{viewTarget.legal_document_name || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-bold text-Mist">Vị trí (Điều/Mục/Khoản)</p>
                    <p className="font-bold text-Branch mt-0.5">{viewTarget.article_reference || '—'}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1 border-t border-Mist/15">
                  <div>
                    <p className="text-[11px] font-bold text-Mist">Trang tham chiếu</p>
                    <p className="font-bold text-Branch mt-0.5">{viewTarget.page_reference ? `${viewTarget.page_reference}` : '—'}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-[11px] font-bold text-Mist">Liên kết tài liệu chính thức</p>
                    {viewTarget.official_url ? (
                      <a
                        href={viewTarget.official_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-Pine hover:underline font-bold mt-0.5 text-xs truncate max-w-full"
                        title={viewTarget.official_url}
                      >
                        🌐 {viewTarget.official_url} <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" />
                      </a>
                    ) : (
                      <p className="text-Mist mt-0.5">—</p>
                    )}
                  </div>
                </div>

                {/* Trích dẫn nguyên văn (Verbatim Quote) */}
                <div className="pt-2 border-t border-Mist/15">
                  <p className="text-[11px] font-bold text-Mist flex items-center gap-1 mb-1">
                    <FileText className="w-3.5 h-3.5 text-Berry" />
                    Trích dẫn nguyên văn từ tài liệu nguồn (Verbatim Quote):
                  </p>
                  {viewTarget.original_quote ? (
                    <blockquote className="bg-white p-3 rounded-xl border-l-4 border-l-Berry border border-Mist/20 text-xs italic text-Branch leading-relaxed whitespace-pre-wrap">
                      "{viewTarget.original_quote}"
                    </blockquote>
                  ) : (
                    <p className="text-xs text-Mist italic">Chưa lưu trữ trích dẫn nguyên văn.</p>
                  )}
                </div>
              </div>

              {/* Interpretive Content / Audit Criteria */}
              <div className="space-y-3">
                <h4 className="text-xs font-extrabold text-Pine uppercase tracking-wider">
                  Nội dung diễn giải & Tiêu chí kiểm tra
                </h4>

                <div className="bg-white rounded-2xl p-3.5 border border-Mist/25 space-y-1">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-Pine">
                    <span className="w-2 h-2 rounded-full bg-Pine" />
                    Tiếng Việt:
                  </div>
                  <p className="text-xs text-Branch leading-relaxed whitespace-pre-wrap pl-3">
                    {content_vi}
                  </p>
                </div>

                <div className="bg-white rounded-2xl p-3.5 border border-Mist/25 space-y-1">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-Pine">
                    <span className="w-2 h-2 rounded-full bg-Berry" />
                    English:
                  </div>
                  <p className="text-xs text-Branch leading-relaxed whitespace-pre-wrap pl-3">
                    {content_en}
                  </p>
                </div>
              </div>

              {/* Footer Buttons */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-Mist/20">
                <span className="text-[11px] text-Mist font-medium">
                  ID: #{viewTarget.id} · Cập nhật: {new Date(viewTarget.created_at).toLocaleDateString('vi-VN')}
                </span>
                <div className="flex gap-2">
                  {canModifyStandard(viewTarget) && viewTarget.is_active && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailModalOpen(false)
                        openEdit(viewTarget)
                      }}
                      className="px-4 py-2 bg-Pine text-white text-xs font-extrabold rounded-xl hover:bg-Pine/90 transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Chỉnh sửa
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailModalOpen(false)}
                    className="px-4 py-2 border border-Mist/40 text-Branch text-xs font-bold rounded-xl hover:bg-Snowflake transition-all cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            </div>
          )
        })()}
      </Modal>

      {/* Create/Edit Modal */}
      <Modal
        isOpen={modalOpen}
        title={editTarget ? 'Chỉnh sửa tiêu chuẩn' : 'Tạo tiêu chuẩn riêng'}
        onClose={() => setModalOpen(false)}
        size="lg"
      >
        <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-extrabold uppercase tracking-wider text-Pine">Mã tiêu chuẩn *</label>
                {!editTarget && (
                  <button
                    type="button"
                    onClick={() => form.group_id && fetchSuggestedCode(Number(form.group_id))}
                    disabled={codeSuggesting}
                    className="text-[10px] font-bold text-Berry hover:underline flex items-center gap-0.5 cursor-pointer"
                    title="Gợi ý lại mã theo nhóm đã chọn"
                  >
                    <RefreshCw className={`w-3 h-3 ${codeSuggesting ? 'animate-spin' : ''}`} /> Gợi ý mã
                  </button>
                )}
              </div>
              <input
                type="text"
                disabled={!!editTarget}
                value={form.standard_code}
                onChange={(e) => setForm((f) => ({ ...f, standard_code: e.target.value }))}
                placeholder="CUSTOM-LD-01"
                className="w-full px-3.5 py-2.5 border border-Mist/40 rounded-xl text-sm focus:outline-none focus:border-Pine bg-white font-mono disabled:bg-Snowflake font-semibold"
              />
              <p className="text-[10px] text-Mist mt-1">Định dạng: CUSTOM-{"{NHÓM}"}-{"{STT}"}</p>
            </div>
            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-Pine mb-1.5">Phạm vi áp dụng</label>
              <select
                value={form.jurisdiction}
                onChange={(e) => setForm((f) => ({ ...f, jurisdiction: e.target.value }))}
                className="w-full px-3.5 py-2.5 border border-Mist/40 rounded-xl text-sm font-bold focus:outline-none focus:border-Pine bg-white text-Pine cursor-pointer"
              >
                <option value="Global">Global (RBA)</option>
                <option value="VN">Việt Nam</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-Pine mb-1.5">Mức độ ưu tiên</label>
              <select
                value={form.priority_level}
                onChange={(e) => setForm((f) => ({ ...f, priority_level: e.target.value }))}
                className="w-full px-3.5 py-2.5 border border-Mist/40 rounded-xl text-sm font-bold focus:outline-none focus:border-Pine bg-white text-Pine cursor-pointer"
              >
                <option value="1">Mức 1 – Nghiêm trọng (Bắt buộc)</option>
                <option value="2">Mức 2 – Quan trọng (Khuyến nghị)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-Pine mb-1.5">Tên tiêu chuẩn *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Ví dụ: Quy định phụ cấp ca đêm tối thiểu 30%"
                className="w-full px-3.5 py-2.5 border border-Mist/40 rounded-xl text-sm focus:outline-none focus:border-Pine bg-white text-Branch"
              />
            </div>
            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-Pine mb-1.5">Nhóm tiêu chuẩn *</label>
              <select
                value={form.group_id}
                onChange={(e) => handleGroupSelect(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-Mist/40 rounded-xl text-sm font-bold focus:outline-none focus:border-Pine bg-white text-Branch cursor-pointer"
              >
                <option value="">-- Chọn nhóm tiêu chuẩn --</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.group_name}</option>)}
              </select>
            </div>
          </div>

          {/* SECTION NHẬP THÔNG TIN PHÁP LÝ (B2B Compliance Standard) */}
          <div className="p-4 bg-Snowflake/50 rounded-2xl border border-Mist/20 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold text-Pine uppercase tracking-wider flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-Berry" /> Nguồn gốc & Căn cứ Pháp lý (B2B Compliance)
              </h4>
              <button
                type="button"
                onClick={handleAiDraftContent}
                disabled={aiDraftLoading}
                className="px-2.5 py-1 text-xs font-bold text-Berry bg-Berry/10 hover:bg-Berry/20 border border-Berry/20 rounded-xl transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50"
                title="Sử dụng Gemini AI để tạo bản thảo tiêu chí kiểm tra"
              >
                <Sparkles className={`w-3.5 h-3.5 ${aiDraftLoading ? 'animate-spin' : ''}`} />
                {aiDraftLoading ? 'Đang soạn thảo...' : '✨ AI hỗ trợ soạn nội dung'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-Branch mb-1">Tên văn bản nguồn</label>
                <input
                  type="text"
                  value={form.legal_document_name}
                  onChange={(e) => setForm((f) => ({ ...f, legal_document_name: e.target.value }))}
                  placeholder="VD: Bộ luật Lao động 2019 (Luật số 45/2019/QH14) hoặc RBA v8.0"
                  className="w-full px-3 py-2 border border-Mist/40 rounded-xl text-xs bg-white text-Pine focus:outline-none focus:border-Pine font-medium"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-Branch mb-1">Vị trí trong tài liệu (Điều/Mục/Khoản)</label>
                <input
                  type="text"
                  value={form.article_reference}
                  onChange={(e) => setForm((f) => ({ ...f, article_reference: e.target.value }))}
                  placeholder="VD: Điều 105, 107 hoặc Mục A3"
                  className="w-full px-3 py-2 border border-Mist/40 rounded-xl text-xs bg-white text-Pine focus:outline-none focus:border-Pine font-medium"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-Branch mb-1">Trang tham chiếu (Page Reference)</label>
                <input
                  type="text"
                  value={form.page_reference}
                  onChange={(e) => setForm((f) => ({ ...f, page_reference: e.target.value }))}
                  placeholder="VD: 4 hoặc 4–5"
                  className="w-full px-3 py-2 border border-Mist/40 rounded-xl text-xs bg-white text-Pine focus:outline-none focus:border-Pine font-medium"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-Branch mb-1">Liên kết tài liệu nguồn (Official URL)</label>
                <input
                  type="url"
                  value={form.official_url}
                  onChange={(e) => setForm((f) => ({ ...f, official_url: e.target.value }))}
                  placeholder="VD: https://vanban.chinhphu.vn/?pageid=27160&docid=198540"
                  className="w-full px-3 py-2 border border-Mist/40 rounded-xl text-xs bg-white text-Pine focus:outline-none focus:border-Pine font-mono"
                />
              </div>
            </div>

            {/* Trích dẫn nguyên văn */}
            <div>
              <label className="block text-[11px] font-bold text-Branch mb-1 flex items-center justify-between">
                <span>Nội dung trích dẫn gốc (Verbatim Quote) - Tùy chọn</span>
                <span className="text-[10px] text-Mist font-normal italic">Trích nguyên văn từ tài liệu nguồn, không qua diễn giải</span>
              </label>
              <textarea
                value={form.original_quote}
                onChange={(e) => setForm((f) => ({ ...f, original_quote: e.target.value }))}
                rows={2}
                placeholder="Đoạn văn bản trích dẫn nguyên văn từ văn bản pháp luật hoặc quy chuẩn gốc..."
                className="w-full px-3 py-2 border border-Mist/40 rounded-xl text-xs bg-white text-Branch focus:outline-none focus:border-Pine resize-none font-serif italic"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-Pine mb-1.5 flex items-center justify-between">
              <span>Nội dung diễn giải / Tiêu chí kiểm tra (Tiếng Việt)</span>
              <span className="text-[10px] text-Mist font-normal">Tiêu chí chi tiết để rà soát hợp đồng</span>
            </label>
            <textarea
              value={form.content_vi}
              onChange={(e) => setForm((f) => ({ ...f, content_vi: e.target.value }))}
              rows={3}
              placeholder="Mô tả chi tiết yêu cầu kiểm toán và tiêu chí xác định vi phạm bằng tiếng Việt..."
              className="w-full px-3.5 py-2.5 border border-Mist/40 rounded-xl text-sm focus:outline-none focus:border-Pine bg-white text-Branch resize-none"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-Pine mb-1.5 flex items-center justify-between">
              <span>Nội dung diễn giải (Tiếng Anh)</span>
              <span className="text-[10px] text-Mist font-normal">Interpretive content in English</span>
            </label>
            <textarea
              value={form.content_en}
              onChange={(e) => setForm((f) => ({ ...f, content_en: e.target.value }))}
              rows={3}
              placeholder="Detailed audit criteria and interpretation in English..."
              className="w-full px-3.5 py-2.5 border border-Mist/40 rounded-xl text-sm focus:outline-none focus:border-Pine bg-white text-Branch resize-none"
            />
          </div>
          <div className="flex gap-3 pt-2 border-t border-Mist/20">
            <button type="button" onClick={() => setModalOpen(false)} className="flex-1 py-2.5 border border-Mist/40 text-Branch text-xs font-bold rounded-xl hover:bg-Snowflake transition-all cursor-pointer">Hủy bỏ</button>
            <button type="button" onClick={handleSave} disabled={saving} className="flex-1 py-2.5 bg-Pine text-white text-xs font-extrabold rounded-xl hover:bg-Pine/90 disabled:opacity-60 transition-all flex items-center justify-center gap-2 cursor-pointer">
              {saving ? <Spinner size="sm" /> : null}
              {editTarget ? 'Lưu thay đổi' : 'Tạo tiêu chuẩn'}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        isOpen={!!confirmDelete}
        title="Xóa tiêu chuẩn?"
        message={`Tiêu chuẩn "${confirmDelete?.name}" sẽ xóa khỏi bộ quét AI và chuyển vào lưu trữ. Bạn có chắc chắn muốn xóa tiêu chuẩn này?`}
        confirmLabel="Đồng ý xóa"
        variant="danger"
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />

      <ConfirmModal
        isOpen={!!confirmRestore}
        title="Khôi phục tiêu chuẩn kiểm toán?"
        message={`Tiêu chuẩn "${confirmRestore?.name}" sẽ được kích hoạt trở lại để áp dụng khi quét AI.`}
        confirmLabel="Khôi phục ngay"
        variant="info"
        onConfirm={handleRestore}
        onCancel={() => setConfirmRestore(null)}
      />
    </MainLayout>
  )
}
