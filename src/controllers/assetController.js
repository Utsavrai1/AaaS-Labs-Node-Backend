const Asset = require('../models/Asset');

exports.getAssets = async (req, res) => {
  try {
    const assets = await Asset.find({ username: req.user.username }).sort({ createdAt: -1 });
    res.json(assets);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.createAsset = async (req, res) => {
  try {
    const { name, type, url, tags, notes } = req.body;
    if (!name || !type || !url) return res.status(400).json({ message: 'name, type, and url are required' });

    const asset = await Asset.create({ username: req.user.username, name, type, url, tags: tags || [], notes });
    res.status(201).json(asset);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.updateAsset = async (req, res) => {
  try {
    const asset = await Asset.findOne({ _id: req.params.id, username: req.user.username });
    if (!asset) return res.status(404).json({ message: 'Asset not found' });

    Object.assign(asset, req.body);
    await asset.save();
    res.json(asset);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.deleteAsset = async (req, res) => {
  try {
    const asset = await Asset.findOneAndDelete({ _id: req.params.id, username: req.user.username });
    if (!asset) return res.status(404).json({ message: 'Asset not found' });
    res.json({ message: 'Deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
