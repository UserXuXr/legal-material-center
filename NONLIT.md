# 非诉正文合成

运行 `npm run dev:nonlit`，打开 `http://127.0.0.1:3017/nonlit/`。批量入口为 `/batch/`。开发环境连接私有素材库。

本版按案件事实底稿和素材正文适配访谈、邮件、书面答复、资料请求、交易及合规记录、明细表。三个门类仍为并购、融资、合规监管；分类沿用15个通用品类，不细分任务阶段。

## 正式网站

静态站点在浏览器内按逐案事实合成单案和批量文书。进入 [非诉材料合成](https://www.defiuris.com/legal-material-center/nonlit/) 可检索并优先选用写法，[批量制作](https://www.defiuris.com/legal-material-center/batch/) 可载入三案示例或导入事实清单。草稿和批次分别保存在当前浏览器的 localStorage 与 IndexedDB。

网站只使用 `online/nonlit/writing.json` 中经过复核的脱敏写法及适用条件。制作记录的来源名以“公开写法”开头，摘要和偏移指向公开写法本身。真实原件、复核摘录、文件名、原件哈希、标注和管理界面保留在本地。实际案件的导出包仍可能包含使用者填写的敏感信息。

更新公开写法时，在本机运行 `node tools/export-nonlit-public.mjs <本地库路径>`，检查 `work/pages/writing.json` 后再更新网站文件。发布工作流不读取私有库。执行 `node tests/nonlit-pages.mjs` 可在禁用网络请求的条件下核验单案和批量合成。

## 本地正文来源

首次配置时，运行以下命令建立空库。将本地库的绝对路径写入 `local_data/nonlit-library-location.json`，格式为 `{"root":"/absolute/path/to/inbox/library"}`。已有素材库只需配置路径。原件、复核数据和实际制件记录不随代码发布。GitHub Pages 不提供本地合成接口。

```sh
python3 -I tools/import-nonlit-library.py --workspace . --output inbox/library
python3 -I tools/append-nonlit-library.py --library inbox/library --manifest local_data/files.json
python3 -I tools/curate-nonlit-authoring.py inbox/library
```

导入后，先在库下维护 `authoring/reviewed.json`，再执行最后一条命令。文件形如 `{"units":[...],"forbidden_literals":[]}`。每项包含 id、source_id（原件 SHA256）、quote（原句）、kinds、topics、domains、statuses（均为数组）、voice 和 pattern（带双花括号的事实字段）。例如访谈可用 `{{question}}\n{{detail}}`。原句多次出现时提供 source_start（UTF-16 位置）。复核后再加入禁用的来源名称，避免沿用其他案例事实。每个单元保存原文字符位置、原句校验值、文种、语气、业务主题及事实槽位。生成前重新读取文本层验证位置；原文变化或已停用时，不用旧素材继续生成。其余原件仍可检索，但未提取的内容不冒充可合成正文素材。

写法单元在私有库 `authoring/writing-units.json`，不会进入网站构建。正文使用素材写法及业务记录方式，主体、金额、日期、事项状态从本案事实绑定；来源案件的实体、具体数字、真实法源及法律结论不搬入新案。维护入口脚本 `python3 -I tools/curate-nonlit-authoring.py <素材库目录>` 依据已复核的选段重建素材单元。新增任意原件尚不支持自动语义仿写，需先复核、抽象槽位并检查适用文种。

## 匹配规则与原件版本

每个写法单元可用 match_any 指定业务关键词数组。合成时须同时符合业务门类、事项主题、文种、状态，以及至少一个关键词。关键词匹配事项名称、说明和相关材料名称，撤回件与未取得件的文件名不参与匹配。扫描件还要在 catalog 的 text_provenance.reviewed_quotes 中记录核对过的 unit_id、quote_sha256、source_start 及页码。未经核对的 OCR 片段不能用于正文。

file、file_version 和 excerpt 取自同一份含摘录的有效回件，优先使用日期最新的一份。actor、action_date、action 和 action_note 对应最近一次经办记录。missing 只列未取得的材料。缺少引用值时跳过该写法。邮件日期取事项和关联记录的最晚日期，示例邮件时刻和邮箱是模拟值。政策稿不附个案材料，调查记录按日期列出经办过程。

批量页的“载入业务细节三案示例”使用 `online/public/examples/nonlit-review-batch.json`。示例均为虚构。开发模式使用本机复核库，网站使用脱敏写法。单独运行 `node tests/nonlit-review.mjs` 可使用合成测试数据验证匹配逻辑。完整正文端到端测试还需要本地复核语料。

## 事实及篇幅

`nonlit-facts/2` 是逐案底稿：每项有id、topic、title、owner、date、status、amount、detail和question。amount采用整数分；未涉及或未登记金额时用null，实际零金额保留0。project_id必须匹配；日期不得晚于资料截止日。同案不同轮换使用同一底稿，轮换不改变金额、状态或发生时间。实际案件应提交实际底稿；单案空白时明确使用 synthetic-scenario 示例，不伪装成资料提取所得。

每项可带 `materials` 和 `history`，向后兼容旧底稿。materials每项最多20份，字段为id、name、date（未知用null）、version、status、excerpt。status为received、partial、draft、missing、withdrawn或confirmed；未取得件不能编造摘录。history每项最多30条，字段为id、date、actor、action、detail。编号须在同案内唯一，日期不得晚于截止日。

请求清单列待补或不完整件；答复、访谈附记及业务记录保留材料版本和实际摘录，交接及调查文书另保留经办动作；台账增加对应原件和历史动作列。邮件只使用已绑定事项，不把事实底稿中存在的文件自动声称为某封邮件已经发送的附件。未提供materials/history时不补造原件或过程。访谈地点及确认状态默认待补录、待确认，不另行声称财务人员已经参会或受访人已收到记录。

正文优先匹配业务主题及门类；同文件优先采用不同写法。人工选中的来源提高优先级，状态不适用的单元仍不能使用。历史税率、合同期限、表决门槛及来源主体不因出现在原件中就移用为新案规则。

取消固定40问、20封邮件、80行明细的补齐。访谈及往来按事项生成，专项文书仅用有关事项，台账一项一行；清单只列本轮实际生成件。若业务事实少，文件会相应较短；不得借无关段落扩写。正常经营和例外都应先进入事实，而非每份文书追加相同的“噪音”段。

事实和自动生成正文分别计算摘要。改动底稿须重新合成；批量制件核对底稿摘要及未编辑正文摘要。单案编辑器的人工修改单列edited标记，保留原始生成摘要；不伪称人工改写仍是未改动的素材适配结果。

## 直接批量使用

批量页可直接导入 `nonlit-compose-batch/2` 清单，先逐案合成、检查，再保存为既有 `material-batch/1` 的business文书批次。界面有“载入非诉正文示例”。示例位于 `online/public/examples/nonlit-body-batch.json`，是三案合成数据，供替换实际事实。多case批次必须逐案提供事实；拒绝重复case ID、整套相同事实仅换主体或数字、跨case高度重复正文。

本地接口：`POST /__nonlit_library/compose`。单案输入 `nonlit-compose/2`，含project、facts及options；返回pack。多案输入 `nonlit-compose-batch/2`，含batch_id、name、cases；case含project、facts、options及可选keys；返回packs、冻结batch及质量记录。

离线编译：

```
node tools/compose-nonlit-batch.mjs 案件清单.json 输出.batch.json [素材库目录]
```

输出batch可直接导入批量制作；伴随的 `.authoring.json` 含逐案事实及来源。WebMCP增加 `compose_nonlit_batch`，输入同一案件清单，合成后保存；后续仍使用render_batch、get_job_status、export_package。原有stage_batch协议保持不变。

Word/PDF与Excel复用既有业务制件引擎。普通融资测算仍在单案页面另附或单独下载，不冒充已纳入批量正文文书。生成文书数量及筛选文种按keys明确，不以重复格式增加独立文书数。

业务ZIP仅放原生文件；作者包单独保留冻结事实、正文单元出处、语气、关联事项、原文校验值和摘要。批量作者包新增 `非诉正文来源与事实.json`。来源可追溯不等于文件已获专家QC或可直接用于真实交易。

## 存储与验证

本地库路径在 `local_data/nonlit-library-location.json`，不入Git。原件按SHA256存一份，多维标签单独维护；不同内容及版本不删除，图片和无文本层PDF不假装已OCR。Vite中间件只供回环地址访问并拒绝异源网页，未打包成线上素材服务器。

增量导入使用 `python3 -I tools/append-nonlit-library.py --library <库目录> --manifest <清单JSON>`。清单files逐件包含path、domains、collection、case_id、case_name；同字节文件关联来源，改动版本另存。导入前备份索引和人工标签，重复导入不重复新增或覆盖原件。未归属具体案例的独立业务样本单独计数，不虚增既有案例来源数。

扫描件可用 `tools/local-reference-ocr.swift` 编译本地Apple Vision程序，再由 `tools/ocr-nonlit-reference.py --library ... --plan ... --executable ... --work ...` 对显式页码执行OCR。选用原句前应核对相应扫描页。OCR只更新派生文本层，保留原件哈希、页码和选段复核记录；不宣称整库或整份长PDF已完成OCR。

验证：`npm run test:nonlit-body`、`npm run test:nonlit`、`npm run test:nonlit-library`、`npm test`、`npm run build`。正文测试实际检查素材变化改变正文、少事项不补齐、冻结事实跨轮一致、来源串入、重复事实拦截、HTTP接口、原文失效停止、原生Word/PDF/Excel及批量作者包。产物在 `work/body-qa/`。

## 段落写法与语气种子

单案的语气种子留空时，每次合成自动选取新值。用“沿用本次种子和轮次”保留当前写法轮次，输入另一个整数即可比较语气。批量合成清单可在顶层填写 `tone_seed`，范围为 0 至 4294967295。每案的 `options.tone_seed` 优先于页面输入和清单的批次设置。批量入口再次制作已保存的文件时沿用原正文。

同一版程序和写法库、同一项目与底稿、文种、偏好、轮次和种子可复现相同的自动正文。种子写入生成记录。语气变化只作用于写法里的固定文字，随后才填入事实及原始摘录。访谈和邮件允许较明显的口吻差异，正式文种只在部分措辞上轮换。台账数据、引文和提问保持原样。同一段在不同种子下也可能选到相同表达。
