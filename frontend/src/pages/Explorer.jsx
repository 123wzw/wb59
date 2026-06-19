import React, { useState, useEffect } from 'react'
import api from '../api.js'

function Explorer() {
  const [blocks, setBlocks] = useState([])
  const [selectedBlock, setSelectedBlock] = useState(null)
  const [chainInfo, setChainInfo] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    setLoading(true)
    try {
      const [blocksRes, infoRes] = await Promise.all([
        api.getBlocks(),
        api.getChainInfo()
      ])
      setBlocks(blocksRes.data)
      setChainInfo(infoRes.data)
    } catch (err) {
      console.error('Failed to load blocks:', err)
    } finally {
      setLoading(false)
    }
  }

  const formatTime = (timestamp) => {
    if (!timestamp) return '-'
    const date = new Date(timestamp * 1000)
    return date.toLocaleString('zh-CN')
  }

  const truncateHash = (hash, len = 12) => {
    if (!hash) return '-'
    if (hash.length <= len * 2) return hash
    return `${hash.slice(0, len)}...${hash.slice(-len)}`
  }

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text)
  }

  return (
    <div>
      <div className="page-header">
        <h2>区块浏览器</h2>
        <p>浏览区块链上的所有区块和交易</p>
      </div>

      {chainInfo && (
        <div className="stats-grid">
          <div className="stat-card">
            <div className="label">区块高度</div>
            <div className="value">{chainInfo.length}</div>
          </div>
          <div className="stat-card">
            <div className="label">总交易数</div>
            <div className="value success">
              {blocks.reduce((sum, b) => sum + (b.transactions?.length || 0), 0)}
            </div>
          </div>
          <div className="stat-card">
            <div className="label">挖矿难度</div>
            <div className="value">{chainInfo.difficulty}</div>
          </div>
          <div className="stat-card">
            <div className="label">链状态</div>
            <div className={`value ${chainInfo.is_valid ? 'success' : 'warning'}`}>
              {chainInfo.is_valid ? '✓ 有效' : '✗ 无效'}
            </div>
          </div>
        </div>
      )}

      <div className="row">
        <div className="col" style={{ minWidth: '350px', maxWidth: '450px' }}>
          <div className="card">
            <h3>
              区块列表
              <button className="btn btn-outline btn-sm" onClick={loadData}>
                刷新
              </button>
            </h3>

            {loading ? (
              <div className="loading">
                <div className="spinner" />
              </div>
            ) : (
              <div style={{ maxHeight: '600px', overflowY: 'auto' }}>
                {[...blocks].reverse().map((block) => (
                  <div
                    key={block.index}
                    className={`account-card ${selectedBlock?.index === block.index ? 'selected' : ''}`}
                    onClick={() => setSelectedBlock(block)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <div style={{ fontWeight: '600', color: '#f1f5f9' }}>
                        区块 #{block.index}
                      </div>
                      <span className="badge badge-success">
                        {block.transactions?.length || 0} 笔交易
                      </span>
                    </div>
                    <div className="hash" style={{ marginBottom: '6px' }}>
                      {truncateHash(block.hash)}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#94a3b8' }}>
                      <span>Nonce: {block.nonce}</span>
                      <span>{formatTime(block.timestamp)}</span>
                    </div>
                    {block.miner && (
                      <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                        矿工: {truncateHash(block.miner, 6)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="col">
          {selectedBlock ? (
            <div>
              <div className="card">
                <h3>区块详情 #{selectedBlock.index}</h3>

                <div className="form-group">
                  <label>区块哈希</label>
                  <div className="hash">{selectedBlock.hash}</div>
                </div>

                <div className="form-group">
                  <label>前一区块哈希</label>
                  <div className="hash">{selectedBlock.previous_hash}</div>
                </div>

                <div className="row">
                  <div className="col">
                    <div style={{ fontSize: '12px', color: '#94a3b8' }}>Nonce</div>
                    <div style={{ color: '#f1f5f9', fontSize: '18px', fontWeight: '600' }}>
                      {selectedBlock.nonce}
                    </div>
                  </div>
                  <div className="col">
                    <div style={{ fontSize: '12px', color: '#94a3b8' }}>时间戳</div>
                    <div style={{ color: '#f1f5f9', fontSize: '13px' }}>
                      {formatTime(selectedBlock.timestamp)}
                    </div>
                  </div>
                  <div className="col">
                    <div style={{ fontSize: '12px', color: '#94a3b8' }}>交易数</div>
                    <div style={{ color: '#f1f5f9', fontSize: '18px', fontWeight: '600' }}>
                      {selectedBlock.transactions?.length || 0}
                    </div>
                  </div>
                </div>

                {selectedBlock.miner && (
                  <div className="form-group" style={{ marginTop: '16px' }}>
                    <label>矿工地址</label>
                    <div className="hash">{selectedBlock.miner}</div>
                  </div>
                )}
              </div>

              <div className="card">
                <h3>区块内交易 ({selectedBlock.transactions?.length || 0})</h3>

                {!selectedBlock.transactions || selectedBlock.transactions.length === 0 ? (
                  <div className="empty-state">
                    <p>该区块无交易</p>
                  </div>
                ) : (
                  <table className="table">
                    <thead>
                      <tr>
                        <th>类型</th>
                        <th>发送方</th>
                        <th>接收方</th>
                        <th>金额</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedBlock.transactions.map((tx, idx) => (
                        <tr key={idx}>
                          <td>
                            <span className={`tx-type ${tx.tx_type}`}>
                              {tx.tx_type}
                            </span>
                          </td>
                          <td>
                            <span className="hash" title={tx.sender}>
                              {truncateHash(tx.sender, 8)}
                            </span>
                          </td>
                          <td>
                            <span className="hash" title={tx.recipient}>
                              {truncateHash(tx.recipient, 8)}
                            </span>
                          </td>
                          <td style={{ color: '#4ade80', fontWeight: '600' }}>
                            {tx.amount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="card">
                <h3>完整数据</h3>
                <div className="code-block">
                  <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                    {JSON.stringify(selectedBlock, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          ) : (
            <div className="card">
              <div className="empty-state">
                <div className="empty-state-icon">🔍</div>
                <p>选择左侧区块查看详情</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default Explorer
