import React, { useState, useEffect } from 'react'
import api from '../api.js'

function Transactions({ selectedAccount, refresh }) {
  const [transactions, setTransactions] = useState([])
  const [pendingTxs, setPendingTxs] = useState([])
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [txTypeFilter, setTxTypeFilter] = useState('')
  const [total, setTotal] = useState(0)
  const [limit] = useState(50)
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(true)
  const [searchInput, setSearchInput] = useState('')

  useEffect(() => {
    loadData()
    const interval = setInterval(loadData, 3000)
    return () => clearInterval(interval)
  }, [selectedAccount, filter, search, txTypeFilter, offset, refresh])

  const loadData = async () => {
    setLoading(true)
    try {
      const address = filter === 'mine' ? selectedAccount : null
      const params = { address, limit, offset }
      if (search) params.search = search
      if (txTypeFilter) params.tx_type = txTypeFilter

      const [txRes, pendingRes] = await Promise.all([
        api.getTransactions(params),
        api.getPendingTransactions()
      ])

      if (txRes.data && Array.isArray(txRes.data.transactions)) {
        setTransactions(txRes.data.transactions)
        setTotal(txRes.data.total || 0)
      } else if (Array.isArray(txRes.data)) {
        setTransactions(txRes.data)
        setTotal(txRes.data.length)
      } else {
        setTransactions([])
        setTotal(0)
      }
      setPendingTxs(pendingRes.data)
    } catch (err) {
      console.error('Failed to load transactions:', err)
    } finally {
      setLoading(false)
    }
  }

  const handleSearch = (e) => {
    e.preventDefault()
    setSearch(searchInput.trim())
    setOffset(0)
  }

  const clearSearch = () => {
    setSearchInput('')
    setSearch('')
    setTxTypeFilter('')
    setOffset(0)
  }

  const handleTxTypeChange = (e) => {
    setTxTypeFilter(e.target.value)
    setOffset(0)
  }

  const formatTime = (timestamp) => {
    if (!timestamp) return '-'
    const date = new Date(timestamp * 1000)
    return date.toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
  }

  const truncateHash = (hash, len = 8) => {
    if (!hash) return '-'
    if (hash.length <= len * 2) return hash
    return `${hash.slice(0, len)}...${hash.slice(-len)}`
  }

  const isIncoming = (tx) => {
    return tx.recipient === selectedAccount && tx.sender !== selectedAccount
  }

  const getTxAmount = (tx) => {
    if (tx.tx_type === 'reward' || tx.tx_type === 'genesis') {
      return `+${tx.amount}`
    }
    if (isIncoming(tx)) {
      return `+${tx.amount}`
    }
    if (tx.sender === selectedAccount) {
      return `-${tx.amount}`
    }
    return tx.amount
  }

  const getTxAmountColor = (tx) => {
    if (tx.tx_type === 'reward' || tx.tx_type === 'genesis') {
      return '#4ade80'
    }
    if (isIncoming(tx)) {
      return '#4ade80'
    }
    if (tx.sender === selectedAccount) {
      return '#f87171'
    }
    return '#e2e8f0'
  }

  const filterTabs = [
    { key: 'all', label: '全部交易' },
    { key: 'mine', label: '我的交易' },
  ]

  const txTypeOptions = [
    { value: '', label: '全部类型' },
    { value: 'transfer', label: '转账 (transfer)' },
    { value: 'deploy_contract', label: '部署合约 (deploy_contract)' },
    { value: 'call_contract', label: '调用合约 (call_contract)' },
    { value: 'reward', label: '挖矿奖励 (reward)' },
    { value: 'genesis', label: '创世 (genesis)' },
  ]

  const totalPages = Math.ceil(total / limit)
  const currentPage = Math.floor(offset / limit) + 1

  return (
    <div>
      <div className="page-header">
        <h2>交易记录</h2>
        <p>查看所有交易历史和待处理交易，支持地址模糊搜索</p>
      </div>

      <div className="row">
        <div className="col" style={{ minWidth: '300px', maxWidth: '350px' }}>
          <div className="card">
            <h3>待处理交易 ({pendingTxs.length})</h3>
            {pendingTxs.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">⏳</div>
                <p style={{ fontSize: '13px' }}>暂无待处理交易</p>
              </div>
            ) : (
              pendingTxs.map((tx, idx) => (
                <div key={idx} className="account-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span className={`tx-type ${tx.tx_type}`}>{tx.tx_type}</span>
                    <span className="badge badge-pending">PENDING</span>
                  </div>
                  <div style={{ fontSize: '12px', color: '#94a3b8', marginBottom: '4px' }}>
                    <span className="hash">{truncateHash(tx.sender, 6)}</span>
                    <span style={{ margin: '0 8px' }}>→</span>
                    <span className="hash">{truncateHash(tx.recipient, 6)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '14px', fontWeight: '600', color: '#fbbf24' }}>
                      {tx.amount}
                    </span>
                    {tx.data && tx.data._fee != null && (
                      <span style={{ fontSize: '11px', color: '#a78bfa' }}>
                        手续费: {tx.data._fee}
                      </span>
                    )}
                  </div>
                  {tx.data && tx.data._priority && (
                    <div style={{ fontSize: '11px', color: '#22d3ee', marginTop: '4px' }}>
                      优先级: {tx.data._priority}
                    </div>
                  )}
                </div>
              ))
            )}

            {pendingTxs.length > 0 && (
              <div className="divider" />
            )}

            <div style={{ fontSize: '12px', color: '#94a3b8', lineHeight: '1.6' }}>
              <strong>说明:</strong> 待处理交易需要挖矿后才会被写入区块链。前往仪表盘点击"挖出区块"来处理这些交易。交易按手续费优先级排序打包。
            </div>
          </div>
        </div>

        <div className="col">
          <div className="card">
            <h3 style={{ flexWrap: 'wrap', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                交易历史
                <span className="badge badge-info" style={{ marginLeft: '8px' }}>共 {total} 条</span>
              </div>
              <div style={{ display: 'flex', gap: '4px' }}>
                {filterTabs.map((tab) => (
                  <button
                    key={tab.key}
                    className={`btn btn-sm ${filter === tab.key ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => { setFilter(tab.key); setOffset(0) }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </h3>

            <div style={{
              display: 'flex',
              gap: '10px',
              marginBottom: '20px',
              flexWrap: 'wrap',
              alignItems: 'center'
            }}>
              <form onSubmit={handleSearch} style={{ display: 'flex', gap: '8px', flex: 1, minWidth: '280px' }}>
                <input
                  type="text"
                  className="input"
                  placeholder="🔍 搜索地址/交易哈希/合约地址..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  style={{ flex: 1 }}
                />
                <button type="submit" className="btn btn-sm btn-primary">搜索</button>
                {(search || txTypeFilter) && (
                  <button type="button" className="btn btn-sm btn-outline" onClick={clearSearch}>清除</button>
                )}
              </form>

              <select
                className="input"
                value={txTypeFilter}
                onChange={handleTxTypeChange}
                style={{ maxWidth: '220px' }}
              >
                {txTypeOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            {(search || txTypeFilter) && (
              <div style={{
                padding: '10px 14px',
                background: 'rgba(34, 211, 238, 0.08)',
                border: '1px solid rgba(34, 211, 238, 0.25)',
                borderRadius: '8px',
                marginBottom: '16px',
                fontSize: '13px',
                color: '#22d3ee'
              }}>
                <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                  {search && <span>🔍 搜索: "{search}"</span>}
                  {txTypeFilter && <span>🏷️ 类型: {txTypeFilter}</span>}
                  <span>📊 匹配: {total} 条结果</span>
                </div>
              </div>
            )}

            {loading ? (
              <div className="loading">
                <div className="spinner" />
              </div>
            ) : transactions.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">📜</div>
                <p>暂无交易记录</p>
                {(search || txTypeFilter) && (
                  <p style={{ fontSize: '13px', color: '#94a3b8' }}>尝试调整搜索条件或清除筛选</p>
                )}
              </div>
            ) : (
              <>
                <table className="table">
                  <thead>
                    <tr>
                      <th>类型</th>
                      <th>交易哈希</th>
                      <th>区块</th>
                      <th>发送方</th>
                      <th>接收方</th>
                      <th>金额</th>
                      <th>手续费</th>
                      <th>时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((tx, idx) => (
                      <tr key={idx}>
                        <td>
                          <span className={`tx-type ${tx.tx_type}`}>{tx.tx_type}</span>
                        </td>
                        <td>
                          <span className="hash" title={tx.tx_hash}>
                            {truncateHash(tx.tx_hash)}
                          </span>
                        </td>
                        <td>
                          <span className="badge badge-success">#{tx.block_index}</span>
                        </td>
                        <td>
                          <span className="hash" title={tx.sender}>
                            {truncateHash(tx.sender, 6)}
                          </span>
                        </td>
                        <td>
                          <span className="hash" title={tx.recipient}>
                            {truncateHash(tx.recipient, 6)}
                          </span>
                        </td>
                        <td style={{ fontWeight: '600', color: getTxAmountColor(tx) }}>
                          {getTxAmount(tx)}
                        </td>
                        <td style={{ color: '#a78bfa', fontSize: '12px' }}>
                          {tx.data && tx.data._fee != null ? tx.data._fee : '-'}
                        </td>
                        <td style={{ color: '#94a3b8', fontSize: '11px' }}>
                          {formatTime(tx.timestamp)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {totalPages > 1 && (
                  <div style={{
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    gap: '10px',
                    marginTop: '16px',
                    paddingTop: '16px',
                    borderTop: '1px solid rgba(148, 163, 184, 0.15)'
                  }}>
                    <button
                      className="btn btn-sm btn-outline"
                      disabled={currentPage === 1}
                      onClick={() => setOffset(Math.max(0, offset - limit))}
                    >
                      ← 上一页
                    </button>
                    <span style={{ fontSize: '13px', color: '#94a3b8' }}>
                      第 {currentPage} / {totalPages} 页
                    </span>
                    <button
                      className="btn btn-sm btn-outline"
                      disabled={currentPage >= totalPages}
                      onClick={() => setOffset(offset + limit)}
                    >
                      下一页 →
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="card">
            <h3>交易类型说明</h3>
            <div className="row">
              <div className="col">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <span className="tx-type transfer">transfer</span>
                  <span style={{ fontSize: '12px', color: '#94a3b8' }}>普通转账交易 (基础费 0.1)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <span className="tx-type deploy_contract">deploy_contract</span>
                  <span style={{ fontSize: '12px', color: '#94a3b8' }}>部署智能合约 (基础费 1.0)</span>
                </div>
              </div>
              <div className="col">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <span className="tx-type call_contract">call_contract</span>
                  <span style={{ fontSize: '12px', color: '#94a3b8' }}>调用合约函数 (基础费 0.2)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <span className="tx-type reward">reward</span>
                  <span style={{ fontSize: '12px', color: '#94a3b8' }}>挖矿奖励 + 手续费收入</span>
                </div>
              </div>
            </div>
            <div className="divider" />
            <div style={{ fontSize: '12px', color: '#94a3b8', lineHeight: '1.7' }}>
              <strong style={{ color: '#e2e8f0' }}>手续费优先级:</strong>
              <span style={{ margin: '0 10px' }}>🟢 Slow (无加成)</span>
              <span style={{ margin: '0 10px' }}>🟡 Standard (+0.1)</span>
              <span style={{ margin: '0 10px' }}>🔴 Fast (+0.5)</span>
              <br />
              高优先级的交易会被矿工优先打包。手续费 = (基础费 + 数据费 + 优先级费 + 复杂度费) × Gas价格
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Transactions
